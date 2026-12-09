import { expect, it } from 'vitest';
import { needsSessionCheck } from './sessionRecovery';

it('只在退出请求被拒绝且没有其他明确业务错误时复核 Cookie', () => {
  expect(
    needsSessionCheck({
      response: { status: 401, data: { code: '0x000-00005' } },
    }),
  ).toBe(true);
  expect(
    needsSessionCheck({
      response: { status: 401, data: { code: '0x000-00023' } },
    }),
  ).toBe(false);
  expect(needsSessionCheck({ response: { status: 503 } })).toBe(false);
});
