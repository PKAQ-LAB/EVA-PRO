import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import IconMap from './appicon';
import { outlinedGroups } from './components/IconSelect/outlined';

vi.mock('./components/IconSelect/outlined', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./components/IconSelect/outlined')>();
  return {
    outlinedGroups: original.outlinedGroups.map(([names, load]) => [
      names,
      vi.fn(async () => load()),
    ]),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('预置菜单立即显示，未知图标仍交由菜单或模块页自行处理', () => {
  const { container } = render(
    <>
      {IconMap.setting}
      {IconMap.profile}
    </>,
  );
  expect(container.querySelectorAll('svg')).toHaveLength(2);
  expect(IconMap['no-such-icon']).toBeUndefined();
  expect(IconMap.constructor).toBeUndefined();
  expect(Reflect.get(IconMap, Symbol.iterator)).toBeUndefined();
  expect(
    outlinedGroups.every(([, load]) => !vi.mocked(load).mock.calls.length),
  ).toBe(true);
});

it('图标别名共用节点，渲染时只请求目标分组', async () => {
  const item = IconMap['account-book'];
  expect(IconMap.AccountBookTwoTone).toBe(item);
  expect(IconMap.account_book).toBe(item);
  expect(
    outlinedGroups.every(([, load]) => !vi.mocked(load).mock.calls.length),
  ).toBe(true);
  const { container } = render(item);
  await waitFor(() =>
    expect(container.querySelector('[data-icon="account-book"]')).toBeTruthy(),
  );
  expect(
    outlinedGroups.flatMap(([, load]) => vi.mocked(load).mock.calls),
  ).toHaveLength(1);
});

it('图标脚本失败时保留菜单，重新解析时允许恢复', async () => {
  const group = outlinedGroups.find(([names]) =>
    names.split(' ').includes('CameraOutlined'),
  );

  // 测试必须命中当前依赖的实际图标分组。
  if (!group) throw new Error('缺少相机图标分组');
  vi.mocked(group[1]).mockRejectedValueOnce(new Error('模拟脚本不可用'));
  const initial = IconMap.camera;
  const view = render(<div>相机{initial}</div>);
  await waitFor(() => expect(IconMap.camera).not.toBe(initial));
  expect(view.container.textContent).toContain('相机');
  expect(view.container.querySelector('[data-icon="appstore"]')).toBeTruthy();
  view.rerender(<div>相机{IconMap.camera}</div>);
  await waitFor(() =>
    expect(view.container.querySelector('[data-icon="camera"]')).toBeTruthy(),
  );
});

it('分组清单完整覆盖已安装版本的线框图标', async () => {
  const library = await import('@ant-design/icons');
  const names = Object.keys(library).filter((name) =>
    name.endsWith('Outlined'),
  );
  const loaded = await Promise.all(
    outlinedGroups.map(async ([index, load]) => {
      const exports = Object.keys(await load()).sort();
      expect(exports).toEqual(index.split(' ').sort());
      return exports;
    }),
  );
  expect(loaded.flat().sort()).toEqual(names.sort());
});
