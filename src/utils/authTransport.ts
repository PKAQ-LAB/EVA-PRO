import type { RequestOptions } from '@@/plugin-request/request';
import { request } from '@umijs/max';
export const webRequestHeaders = { 'X-EVA-Request': '1' };

export function apiPath(config: RequestOptions): string | undefined {
  if (!config.url) return;
  const base = new URL(config.baseURL || '/', window.location.origin);
  if (base.origin !== window.location.origin) return;
  const target = new URL(config.url, base);
  if (target.origin === base.origin && target.pathname.startsWith('/api/'))
    return target.pathname;
  return undefined;
}

export async function replayRequest(config: RequestOptions) {
  const { url, ...options } = config;
  // 响应拦截器的调用方仍需解析一次 Axios 响应。
  if (!url) throw new Error('请求缺少 URL');
  return request(url, {
    ...options,
    getResponse: true,
    skipErrorHandler: true,
  });
}

export interface AuthResponse {
  status?: number;
  headers?: Record<string, unknown>;
  data?: { success?: boolean; code?: string };
}
