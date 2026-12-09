import type { RequestOptions } from '@@/plugin-request/request';
import { request } from '@umijs/max';
export const webRequestHeaders = { 'X-EVA-Request': '1' };

/**
 * 限定认证拦截器的作用范围。
 * 同时校验基础地址和最终路径，避免向外部服务附带应用认证设置。
 */
export function apiPath(config: RequestOptions): string | undefined {
  // 缺少地址时不参与认证。
  if (!config.url) return;
  const base = new URL(config.baseURL || '/', window.location.origin);

  // 外部基础地址不得携带应用凭据。
  if (base.origin !== window.location.origin) return;
  const target = new URL(config.url, base);

  // 仅处理同源业务接口。
  if (target.origin === base.origin && target.pathname.startsWith('/api/'))
    return target.pathname;
  return undefined;
}

/**
 * 在既有拦截链中重新提交允许重试的请求。
 * 保留调用方需要的响应和请求参数，避免重复弹出错误消息。
 */
export async function replayRequest(config: RequestOptions) {
  const { url, ...options } = config;
  // 响应拦截器的调用方仍需解析一次 Axios 响应。
  // 无法定位原请求时禁止重试。
  if (!url) throw new Error('请求缺少 URL');
  return request(url, {
    ...options,
    getResponse: true,
    skipErrorHandler: true,
  });
}

export interface AuthResponse {
  // 服务端返回的 HTTP 状态码。
  status?: number;
  // 认证层标记所在的响应头。
  headers?: Record<string, unknown>;
  // 当前接口返回的业务数据。
  data?: { success?: boolean; code?: string };
}
