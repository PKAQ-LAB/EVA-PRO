import type { RequestOptions } from '@@/plugin-request/request';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { errorConfig } from './requestErrorConfig';
import { login, outLogin } from './services/auth';
import { pendingLogoutKey, sessionChanged } from './utils/authState';
import { recordRotation, watchSessionActivity } from './utils/tokenRefresh';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@umijs/max', () => ({
  request: mocks.request,
  history: { location: {} },
}));

const prepare = errorConfig.requestInterceptors?.[0] as (
  options: RequestOptions,
) => RequestOptions;
const directory = '/api/projects/demo/entries';
let stop: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => {
  stop?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * 触发真实指针事件的回调。
 * 将轮换响应留待测试控制，模拟按下鼠标后紧接目录点击。
 */
function beginRotation() {
  const pending = Promise.withResolvers<Response>();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => pending.promise),
  );
  const listener = vi.spyOn(window, 'addEventListener');
  recordRotation(Date.now() - 1);
  stop = watchSessionActivity();
  const activity = listener.mock.calls.find(
    ([name]) => name === 'pointerdown',
  )?.[1] as EventListener;
  activity({ isTrusted: true } as Event);
  return () => pending.resolve(new Response('{"success":true}'));
}

/**
 * 使用拦截器最终返回的请求适配器。
 * 直接观察传输层被调用的次数和时机，不连接外部服务。
 */
function dispatch(
  adapter: () => Promise<unknown>,
  options: RequestOptions = {},
) {
  const config = prepare({
    url: directory,
    method: 'GET',
    adapter: adapter as RequestOptions['adapter'],
    ...options,
  });
  return (config.adapter as (request: RequestOptions) => Promise<unknown>)(
    config,
  );
}

it('轮换先到时目录只用新 Cookie 发一次，写入也只发一次', async () => {
  const finish = beginRotation();
  const send = vi.fn(async () => 'ok');
  const read = dispatch(send);
  const upload = dispatch(send, { method: 'POST', data: new FormData() });
  const remove = dispatch(send, { method: 'DELETE' });
  await Promise.resolve();
  const before = send.mock.calls.length;
  finish();
  await Promise.all([read, upload, remove]);
  expect(before).toBe(0);
  expect(send).toHaveBeenCalledTimes(3);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('无 Web Locks 时等待迟到的轮换 Cookie 再撤销登录', async () => {
  const finish = beginRotation();
  mocks.request.mockResolvedValueOnce({ success: true });
  const logout = outLogin();
  expect(localStorage.getItem(pendingLogoutKey)).toBe('1');
  const before = mocks.request.mock.calls.length;
  finish();
  await logout;
  expect(before).toBe(0);
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
    '/api/auth/logout',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(localStorage.getItem(pendingLogoutKey)).toBeNull();
});

it('无 Web Locks 时登录等待其他标签的轮换结束', async () => {
  const key = 'eva.session.traffic.rotation';
  localStorage.setItem(key, `${Date.now() + 5000}:other`);
  mocks.request.mockResolvedValueOnce({ success: true });
  const entering = login({ account: 'fixture' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  const before = mocks.request.mock.calls.length;
  localStorage.removeItem(key);
  await entering;
  expect(before).toBe(0);
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
    '/api/auth/login',
    expect.objectContaining({ method: 'POST' }),
  );
});

it('先发出的查询完成前跳过轮换，多个查询可以并行', async () => {
  const pending = Promise.withResolvers<void>();
  const send = vi.fn(() => pending.promise);
  const first = dispatch(send);
  const second = dispatch(send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  const finish = beginRotation();
  await Promise.resolve();
  const count = vi.mocked(fetch).mock.calls.length;
  pending.resolve();
  finish();
  await Promise.all([first, second]);
  expect(count).toBe(0);
});

it.each(['取消', '切换登录', '退出'])(
  '等待轮换期间%s，禁止发出请求',
  async (action) => {
    const finish = beginRotation();
    const controller = new AbortController();
    const send = vi.fn(async () => 'ok');
    const read = dispatch(send, { signal: controller.signal });
    // 分别模拟页面取消、其他标签完成登录和待撤销状态。
    if (action === '取消') controller.abort();
    else if (action === '切换登录') sessionChanged();
    else localStorage.setItem(pendingLogoutKey, '1');
    finish();
    await expect(read).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  },
);

it('未收到响应时也不根据浏览器本地标记重放原查询', async () => {
  const config = prepare({ url: directory, method: 'GET' });
  const error = { config, request: {} };
  const chain = errorConfig.responseInterceptors?.[0];

  // 测试必须执行真实错误回调，缺少拦截器时立即失败。
  if (!Array.isArray(chain)) throw new Error('未配置响应拦截器');
  const [, reject] = chain as [unknown, (error: unknown) => Promise<unknown>];
  await expect(reject(error)).rejects.toBe(error);
  expect(mocks.request).not.toHaveBeenCalled();
});

it('其他标签持有轮换锁时重新校验登录周期，登录退出接口不重复等待', async () => {
  const release = Promise.withResolvers<void>();
  const request = vi.fn(async (_key, _options, execute) => {
    await release.promise;
    return execute();
  });
  vi.stubGlobal('navigator', { locks: { request } });
  const send = vi.fn(async () => 'ok');
  const read = dispatch(send);
  await dispatch(send, { url: '/api/auth/logout', method: 'POST' });
  await dispatch(send, { url: '/api/auth/login', method: 'POST' });
  expect(request).toHaveBeenCalledExactlyOnceWith(
    'eva.session.traffic',
    { mode: 'shared' },
    expect.any(Function),
  );
  sessionChanged();
  release.resolve();
  await expect(read).rejects.toThrow('登录状态已变更');
  expect(send).toHaveBeenCalledTimes(2);
});

it('另一标签在读时不排队轮换，保留到期计划', async () => {
  const request = vi.fn(async (_key, _options, execute) => execute(null));
  vi.stubGlobal('navigator', { locks: { request } });
  const finish = beginRotation();
  finish();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    'eva.session.traffic',
    { mode: 'exclusive', ifAvailable: true },
    expect.any(Function),
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(
    JSON.parse(localStorage.getItem('eva.session.rotateAt') || '{}').at,
  ).toBeLessThan(Date.now());
});

it('退化环境等待跨页轮换结束，异常请求后清除标记', async () => {
  const key = 'eva.session.traffic.rotation';
  localStorage.setItem(key, String(Date.now() + 5000));
  const send = vi.fn(async () => {
    throw new Error('断开');
  });
  const read = dispatch(send);
  await Promise.resolve();
  expect(send).not.toHaveBeenCalled();
  localStorage.removeItem(key);
  await expect(read).rejects.toThrow('断开');
  const registered = vi.mocked(localStorage.setItem).mock.calls;
  expect(registered).toHaveLength(2);

  // 测试环境的存储替身没有 length，逐一检查写入过的全部标记。
  for (const [name] of registered) {
    expect(localStorage.getItem(name)).toBeNull();
  }
  localStorage.setItem(key, String(Date.now() - 1));
  await expect(dispatch(async () => 'ok')).resolves.toBe('ok');
});

it('带取消信号的查询等待共享锁时可以直接出队', async () => {
  const controller = new AbortController();
  const request = vi.fn(async (_key, options) => {
    expect(options.signal).toBe(controller.signal);
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () =>
        reject(new Error('已取消')),
      );
    });
  });
  vi.stubGlobal('navigator', { locks: { request } });
  const send = vi.fn(async () => 'ok');
  const read = dispatch(send, { signal: controller.signal });
  controller.abort();
  await expect(read).rejects.toThrow('已取消');
  expect(send).not.toHaveBeenCalled();
});

it('退化环境保留同毫秒由另一个标签写入的轮换记录', async () => {
  const key = 'eva.session.traffic.rotation';
  const finish = beginRotation();
  const until = localStorage.getItem(key)?.split(':')[0];
  const other = `${until}:other`;
  localStorage.setItem(key, other);
  finish();
  await vi.waitFor(() =>
    expect(
      JSON.parse(localStorage.getItem('eva.session.rotateAt') || '{}').at,
    ).toBeGreaterThan(Date.now()),
  );
  expect(localStorage.getItem(key)).toBe(other);
});

it('轮换返回服务故障时保留 30 秒冷却，避免每次点击重复换号', async () => {
  const listener = vi.spyOn(window, 'addEventListener');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 503 })),
  );
  recordRotation(Date.now() - 1);
  stop = watchSessionActivity();
  const activity = listener.mock.calls.find(
    ([name]) => name === 'pointerdown',
  )?.[1] as EventListener;
  activity({ isTrusted: true } as Event);
  await vi.waitFor(() =>
    expect(localStorage.getItem('eva.session.traffic.rotation')).toBeNull(),
  );
  activity({ isTrusted: true } as Event);
  expect(fetch).toHaveBeenCalledTimes(1);
});
