import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finishPendingLogout, login, outLogin } from '../services/auth';
import { logoutPending } from './authState';
import { recordRotation, watchSessionActivity } from './tokenRefresh';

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

it('轮换只响应到期后的用户交互，竞争失败保留状态', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 409 })),
  );
  const listener = vi.spyOn(window, 'addEventListener');
  recordRotation(Date.now() + 600000);
  const stop = watchSessionActivity();
  const activity = listener.mock.calls.find(
    ([name]) => name === 'pointerdown',
  )?.[1] as EventListener;
  activity({ isTrusted: true } as Event);
  recordRotation(Date.now() - 1);
  window.dispatchEvent(new Event('focus'));
  activity({ isTrusted: false } as Event);
  expect(fetch).not.toHaveBeenCalled();
  activity({ isTrusted: true } as Event);
  activity({ isTrusted: true } as Event);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(fetch).toHaveBeenCalledWith(
    '/api/auth/rotate',
    expect.objectContaining({
      method: 'POST',
      headers: { 'X-EVA-Request': '1' },
    }),
  );
  expect(logoutPending()).toBe(false);
  stop();
});

it('迟到的会话数据不能覆盖新代次的轮换时间', () => {
  recordRotation(20000, 2);
  recordRotation(10000, 1);
  expect(
    JSON.parse(localStorage.getItem('eva.session.rotateAt') || '{}'),
  ).toMatchObject({ at: 20000, generation: 2 });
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
