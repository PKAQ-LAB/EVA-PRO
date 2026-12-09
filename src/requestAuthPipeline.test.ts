import type { RequestOptions } from '@@/plugin-request/request';
import { beforeEach, expect, it, vi } from 'vitest';
import { errorConfig } from './requestErrorConfig';
import { sessionChanged } from './utils/authState';
import { beginDictionarySession } from './utils/dictionaryState';
import { sessionVersions } from './utils/versionSync';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@umijs/max', () => ({
  request: mocks.request,
  history: { location: {} },
}));
const chain = errorConfig.responseInterceptors?.[0];
if (!Array.isArray(chain)) throw new Error('拦截器未配置');
const [success, failure] = chain as [
  (response: any) => Promise<any>,
  (error: any) => Promise<any>,
];
const prepare = errorConfig.requestInterceptors?.[0] as (
  config: RequestOptions,
) => RequestOptions;
const expired = { success: false, code: '0x000-00005' };
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{"success":true}')),
  );
});

it('账号切换后拒绝迟到的成功响应和认证失败', async () => {
  const config = prepare({ url: '/api/sys/account', method: 'POST' });
  sessionChanged();
  await expect(success({ config, status: 200, data: {} })).rejects.toThrow(
    '登录状态已变更',
  );
  await expect(failure({ config, response: { status: 401 } })).rejects.toThrow(
    '登录状态已变更',
  );
  expect(fetch).not.toHaveBeenCalled();
});

it('标记明确的写请求以当前 Cookie 复核，即使恢复也不自动重放', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { user_info: { account: 'fixture' } },
          }),
        ),
    ),
  );
  const config = prepare({ url: '/api/sys/account', method: 'POST' });
  const response = { config, data: expired, status: 200, headers: {} };
  expect(await success(response)).toBe(response);
  const error = {
    config,
    response: {
      status: 401,
      data: expired,
      headers: { 'x-eva-auth-rejected': '1' },
    },
  };
  await expect(failure(error)).rejects.toThrow('重新执行');
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    '/api/auth/session',
    expect.objectContaining({ method: 'GET' }),
  );
  expect(mocks.request).not.toHaveBeenCalled();
});

it('资源禁用和普通服务故障不会刷新或重放写入', async () => {
  const config = prepare({ url: '/api/sys/account', method: 'POST' });
  for (const status of [403, 409, 503]) {
    const error = {
      config,
      response: { status, data: { success: false, code: '0x000-00024' } },
    };
    await expect(failure(error)).rejects.toBe(error);
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(mocks.request).not.toHaveBeenCalled();
});

it('无认证拒绝标记时直接进入错误链，不调用刷新端点', async () => {
  const config = prepare({ url: '/api/auth/session', method: 'GET' });
  const response = { config, status: 200, data: expired };
  expect(await success(response)).toBe(response);
  expect(fetch).not.toHaveBeenCalled();
});

it('HTTP 401 复核成功后仍不跨身份重放业务请求', async () => {
  const snapshot = {
    success: true,
    data: { user_info: { account: 'fixture' }, generation: 2 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(snapshot))),
  );
  const response = {
    status: 401,
    headers: { 'x-eva-auth-rejected': '1' },
    data: {
      success: false,
      code: '0x000-00005',
    },
  };
  const write = {
    config: prepare({ url: '/api/sys/edit', method: 'POST' }),
    response,
  };
  await expect(failure(write)).rejects.toThrow('重新执行');
  expect(mocks.request).not.toHaveBeenCalled();
  mocks.request.mockResolvedValue({ status: 200, data: { success: true } });
  const read = {
    config: prepare({ url: '/api/sys/list', method: 'GET' }),
    response,
  };
  await expect(failure(read)).rejects.toThrow('重新执行');
  expect(mocks.request).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('网关异常不触发额外同步，仍将原始错误交还业务请求', async () => {
  beginDictionarySession();
  const versions = sessionVersions();
  const dictionary = vi.fn(async () => {});
  const menus = vi.fn(async () => {});
  const stop = versions.subscribe({ dictionary, menus });
  const error = {
    config: prepare({ url: '/api/sys/list' }),
    response: { status: 503, headers: { 'x-eva-version': '2.3.4' } },
  };
  await expect(failure(error)).rejects.toBe(error);
  expect(dictionary).not.toHaveBeenCalled();
  expect(menus).not.toHaveBeenCalled();
  stop();
});

it('只采纳本会话业务版本，首个响应触发字典更新，旧请求和外域无效', async () => {
  const old = prepare({ url: '/api/sys/list' });
  beginDictionarySession();
  const versions = sessionVersions();
  versions.observe({ 'x-eva-version': '1.1.1' }, 'menus');
  versions.observe({ 'x-eva-version': '1.1.1' }, 'dictionary');
  const dictionary = vi.fn(async () => {});
  const menus = vi.fn(async () => {});
  const stop = versions.subscribe({ dictionary, menus });
  const headers = { 'x-eva-version': '2.1.1' };
  await success({ config: old, headers });
  await success({
    config: prepare({ url: 'https://example.com/api/test' }),
    headers,
  });
  await success({ config: prepare({ url: '/api/auth/fetchMenus' }), headers });
  expect(dictionary).not.toHaveBeenCalled();
  await success({ config: prepare({ url: '/api/sys/list' }), headers });
  expect(dictionary).toHaveBeenCalledTimes(1);
  expect(menus).not.toHaveBeenCalled();
  stop();
});

it.each(['/api/sys/dictionary/edit', '/api/sys/dictionary/del/7'])(
  '%s 写后由页面显式刷新一次，独立菜单变化仍会触发',
  async (url) => {
    beginDictionarySession();
    const versions = sessionVersions();
    versions.observe({ 'x-eva-version': '1.1.1' }, 'menus');
    versions.observe({ 'x-eva-version': '1.1.1' }, 'dictionary');
    const dictionary = vi.fn(async () => {});
    const menus = vi.fn(async () => {});
    const stop = versions.subscribe({ dictionary, menus });
    await success({
      config: prepare({ url, method: 'POST' }),
      headers: { 'x-eva-version': '2.1.2' },
      data: { success: true },
    });
    expect(dictionary).not.toHaveBeenCalled();
    expect(menus).toHaveBeenCalledTimes(1);
    stop();
  },
);

it('资源拒绝响应可触发权限更新，不吞掉原错误', async () => {
  beginDictionarySession();
  const versions = sessionVersions();
  versions.observe({ 'x-eva-version': '1.1.1' }, 'menus');
  versions.observe({ 'x-eva-version': '1.1.1' }, 'dictionary');
  const menus = vi.fn(async () => {});
  const stop = versions.subscribe({ dictionary: async () => {}, menus });
  const error = {
    config: prepare({ url: '/api/sys/list' }),
    response: { status: 403, headers: { 'x-eva-version': '1.1.2' } },
  };
  await expect(failure(error)).rejects.toBe(error);
  expect(menus).toHaveBeenCalledTimes(1);
  stop();
});
