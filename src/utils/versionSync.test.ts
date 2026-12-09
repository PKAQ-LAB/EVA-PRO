import { expect, it, vi } from 'vitest';
import { createVersionSync } from './versionSync';

const headers = (value: string) => ({ 'x-eva-version': value });
const ready = () => {
  const sync = createVersionSync();
  sync.observe(headers('1.1.1'), 'menus');
  sync.observe(headers('1.1.1'), 'dictionary');
  return sync;
};

it('初始化两份快照独立确认版本，首个业务响应前已发生的菜单变化不会遗漏', () => {
  const sync = createVersionSync();
  sync.observe(headers('1.1.1'), 'menus');
  sync.observe(headers('2.2.2'), 'dictionary');
  const menus = vi.fn(async () => {});
  const dictionary = vi.fn(async () => {});
  sync.subscribe({ menus, dictionary });
  expect(menus).toHaveBeenCalledTimes(1);
  expect(dictionary).not.toHaveBeenCalled();
});

it('旧响应与非法头不覆盖新值，超安全整数仍精确比较', () => {
  const sync = ready();
  sync.observe(headers('9007199254740992.1.1'), 'dictionary');
  const dictionary = vi.fn(async () => {});
  const menus = vi.fn(async () => {});
  sync.subscribe({ dictionary, menus });
  for (const bad of [
    '1.2',
    '2.2.-1',
    '1..9',
    '2.3.4.5',
    '2e3.9.9',
    '0001.01.1',
  ])
    sync.observe(headers(bad));
  expect(dictionary).not.toHaveBeenCalled();
  expect(menus).not.toHaveBeenCalled();
  sync.observe(headers('9007199254740993.1.1'));
  expect(dictionary).toHaveBeenCalledTimes(1);
  expect(() => sync.observe(headers('1.1.1'), 'dictionary')).toThrow();
});

it('并发新版本合并一次追赶，失败不自旋，后续业务响应允许重试', async () => {
  const sync = ready();
  let done!: () => void;
  const menus = vi
    .fn(async () => {})
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          done = resolve;
        }),
    );
  sync.subscribe({ menus, dictionary: async () => {} });
  sync.observe(headers('1.2.1'));
  sync.observe(headers('1.3.1'));
  sync.observe(headers('1.3.2'));
  expect(menus).toHaveBeenCalledTimes(1);
  done();
  await Promise.resolve();
  await Promise.resolve();
  expect(menus).toHaveBeenCalledTimes(2);
  sync.observe(headers('1.3.2'));
  expect(menus).toHaveBeenCalledTimes(3);
});
