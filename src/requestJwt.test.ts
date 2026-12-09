import type { RequestOptions } from '@@/plugin-request/request';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { errorConfig } from './requestErrorConfig';
import { login, outLogin } from './services/auth';
import { logoutPending, sessionChanged } from './utils/authState';

const mocks = vi.hoisted(() => ({ request: vi.fn(), fetch: vi.fn() }));
vi.mock('@umijs/max', () => ({
  request: mocks.request,
  history: { location: { pathname: '/user/login' } },
}));
const chain = errorConfig.responseInterceptors?.[0];
if (!Array.isArray(chain)) throw new Error('缺少响应拦截器');
const [success, failure] = chain as [
  (response: unknown) => Promise<unknown>,
  (error: unknown) => Promise<unknown>,
];
const prepare = errorConfig.requestInterceptors?.[0] as (
  config: RequestOptions,
) => RequestOptions;
const denied = { success: false, code: '0x000-00005' };
const headers = { 'x-eva-auth-rejected': '1' };
const valid = { success: true, data: { user_info: { account: 'fixture' } } };
const reject = (url = '/api/auth/session', method = 'GET') => ({
  status: 200,
  data: denied,
  headers,
  config: prepare({ url, method }),
});
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers });
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  mocks.fetch.mockReset();
  mocks.request.mockReset().mockResolvedValue({ status: 200, data: valid });
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());

it('恢复登录和并发业务 GET 共用一次同源刷新，重试不能再次刷新', async () => {
  mocks.fetch
    .mockResolvedValueOnce(reply(denied))
    .mockResolvedValueOnce(reply({ success: true }));
  await Promise.all([
    success(reject()),
    expect(success(reject('/api/sys/list'))).rejects.toThrow('重新执行'),
  ]);
  expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/session',
    '/api/auth/getAlpha',
  ]);
  expect(mocks.fetch.mock.calls[1][1]).toMatchObject({
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'X-EVA-Request': '1' },
  });
  expect(mocks.request).toHaveBeenCalledTimes(1);
  const [url, config] = mocks.request.mock.calls[0];
  expect(config).toMatchObject({
    _retryAuth: true,
    _retryCount: 1,
    getResponse: true,
  });
  await success({ ...reject(), config: { ...config, url } });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

it('锁内复核已可用时不消耗 RT，拒绝自动重放写操作', async () => {
  mocks.fetch.mockResolvedValueOnce(reply(valid));
  await expect(success(reject('/api/sys/edit', 'POST'))).rejects.toThrow(
    '重新执行',
  );
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.request).not.toHaveBeenCalled();
});

it('409 只用当前 Cookie 复核，不清除其他标签页的成功会话', async () => {
  mocks.fetch
    .mockResolvedValueOnce(reply(denied))
    .mockResolvedValueOnce(reply(denied, 409))
    .mockResolvedValueOnce(reply(valid));
  const response = { ...reject(), status: 401 };
  await failure({ response, config: response.config });
  expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/session',
    '/api/auth/getAlpha',
    '/api/auth/session',
  ]);
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

it('无标记、权限拒绝、跨域、认证写端点及服务器错误不触发续签', async () => {
  for (const response of [
    { ...reject(), headers: {} },
    { ...reject(), status: 503 },
    ...['0x000-00023', '0x000-00024'].map((code) => ({
      ...reject(),
      data: { ...denied, code },
    })),
    reject('https://other.invalid/api/example'),
    ...['login', 'logout', 'getAlpha'].map((name) =>
      reject(`/api/auth/${name}`, 'POST'),
    ),
  ])
    expect(await success(response)).toBe(response);
  expect(mocks.fetch).not.toHaveBeenCalled();
});

it('刷新断网不注销，不重复交换', async () => {
  mocks.fetch
    .mockResolvedValueOnce(reply(denied))
    .mockRejectedValueOnce(new Error('offline'));
  await expect(success(reject())).rejects.toThrow('offline');
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.request).not.toHaveBeenCalled();
});

it('原请求等待期间切换账号，禁止回放或污染新会话', async () => {
  mocks.fetch.mockImplementationOnce(async () => {
    sessionChanged();
    return reply(valid);
  });
  await expect(success(reject())).rejects.toThrow('登录状态已变更');
  expect(mocks.request).not.toHaveBeenCalled();
});

it('无有效 RT 时明确结束，不递归调用刷新', async () => {
  mocks.fetch
    .mockResolvedValueOnce(reply(denied))
    .mockResolvedValueOnce(reply(denied));
  await expect(success(reject())).rejects.toMatchObject({
    code: '0x000-00005',
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.request).not.toHaveBeenCalled();
});

it('409 后仍无有效身份时结束复核，不循环刷新', async () => {
  mocks.fetch
    .mockResolvedValueOnce(reply(denied))
    .mockResolvedValueOnce(reply(denied, 409))
    .mockResolvedValueOnce(reply(denied))
    .mockResolvedValueOnce(reply(denied));
  await expect(success(reject())).rejects.toMatchObject({
    code: '0x000-00005',
  });
  expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/session',
    '/api/auth/getAlpha',
    '/api/auth/session',
    '/api/auth/session',
  ]);
  expect(mocks.request).not.toHaveBeenCalled();
});

const lateLogout = { response: { status: 401, data: denied } };

it('迟到退出遇到两次 JWT 业务拒绝，可完成退出并重新登录', async () => {
  mocks.request.mockRejectedValueOnce(lateLogout).mockResolvedValueOnce(valid);
  mocks.fetch
    .mockResolvedValueOnce(reply(denied))
    .mockResolvedValueOnce(reply(denied));
  await outLogin();
  expect(logoutPending()).toBe(false);
  await login({ account: 'fixture' });
  expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/session',
    '/api/auth/session',
  ]);
  expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/logout',
    '/api/auth/login',
  ]);
});

it('退出复核网络失败保留待退出状态，不刷新不误放行', async () => {
  mocks.request.mockRejectedValueOnce(lateLogout);
  mocks.fetch.mockRejectedValueOnce(new Error('offline'));
  await outLogin();
  expect(logoutPending()).toBe(true);
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
});

it('退出复核确认仍有身份时仅再撤销一次', async () => {
  mocks.request
    .mockRejectedValueOnce(lateLogout)
    .mockResolvedValueOnce({ success: true });
  mocks.fetch.mockResolvedValueOnce(reply(valid));
  await outLogin();
  expect(logoutPending()).toBe(false);
  expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/logout',
    '/api/auth/logout',
  ]);
});

it('退出复核期间切换身份，不得撤销新会话', async () => {
  mocks.request.mockRejectedValueOnce(lateLogout);
  mocks.fetch.mockImplementationOnce(async () => {
    sessionChanged();
    return reply(valid);
  });
  await outLogin();
  expect(mocks.request).toHaveBeenCalledTimes(1);
});

it('共享 Cookie 已被其他身份更新时不回放业务 GET', async () => {
  mocks.fetch.mockResolvedValueOnce(reply(valid));
  await expect(success(reject('/api/sys/list'))).rejects.toThrow('重新执行');
  expect(mocks.request).not.toHaveBeenCalled();
});
