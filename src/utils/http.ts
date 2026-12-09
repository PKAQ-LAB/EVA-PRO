import { request } from '@umijs/max';
import { stringify } from 'qs';
import { trimRequestPayload } from './requestPayload';
import { getNoUndefinedString } from './utils';

/**
 * 按路径获取详情。
 * 清理路径参数并避免缺失值被拼成未定义的文本。
 * GET /{url}/{id-or-empty}
 */
async function get<T = unknown>(url: string, params?: string) {
  return request<T>(
    `${url}/${getNoUndefinedString(trimRequestPayload(params))}`,
  );
}

/**
 * GET 列表，自动序列化 params 为 query string。
 * 把整理后的筛选条件序列化到请求地址。
 */
async function list<T = unknown>(
  url: string,
  params?: Record<string, unknown>,
) {
  const finalUrl = params
    ? `${url}?${stringify(trimRequestPayload(params))}`
    : url;
  return request<T>(finalUrl);
}

/**
 * POST 通用方法。
 * 清理参数首尾空白后发送请求体。
 */
async function post<T = unknown>(url: string, params?: unknown) {
  return request<T>(url, { method: 'POST', data: trimRequestPayload(params) });
}

/**
 * 新增 / 编辑：底层走 POST。
 * 新增与编辑共用提交入口。
 */
export async function edit<T = unknown>(url: string, params?: unknown) {
  return post<T>(url, params);
}

/**
 * 删除：底层走 POST。
 * 通过写请求提交待删记录参数。
 */
export async function del<T = unknown>(url: string, params?: unknown) {
  return post<T>(url, params);
}

const http = { get, list, post, edit, del };
export default http;
