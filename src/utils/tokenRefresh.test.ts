import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finishPendingLogout, login, outLogin } from '../services/auth';
import { logoutPending } from './authState';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@umijs/max', () => ({
  request: mocks.request,
  history: { location: {} },
}));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('离线退出阻止恢复，联网后重试撤销；显式新登录允许重建', async () => {
  mocks.request.mockRejectedValueOnce(new Error('offline'));
  await outLogin();
  expect(logoutPending()).toBe(true);
  mocks.request.mockResolvedValue({ success: true });
  await finishPendingLogout();
  expect(mocks.request).toHaveBeenCalledWith(
    '/api/auth/logout',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(logoutPending()).toBe(false);
  mocks.request.mockRejectedValueOnce(new Error('offline'));
  await outLogin();
  await login({ account: 'fixture' });
  expect(logoutPending()).toBe(false);
  expect(document.cookie).toBe('');
  expect(sessionStorage.length).toBe(0);
});

it('撤销未确认时保留待办，禁止提交新登录覆盖旧 Cookie', async () => {
  const failure = Object.assign(new Error('服务暂不可用'), {
    response: { status: 503 },
  });
  mocks.request.mockRejectedValue(failure);
  await outLogin();
  await expect(login({ account: 'fixture' })).rejects.toBe(failure);
  expect(logoutPending()).toBe(true);
  expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/logout',
    '/api/auth/logout',
  ]);
  mocks.request.mockResolvedValue({ success: true });
  await login({ account: 'fixture' });
  expect(mocks.request.mock.calls.slice(-2).map(([url]) => url)).toEqual([
    '/api/auth/logout',
    '/api/auth/login',
  ]);
  expect(logoutPending()).toBe(false);
});
