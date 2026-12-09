import APIS from '@/apis';
import http from '@/utils/http';
import { enabledStatusToFrozen, frozenToEnabledStatus } from '../adapter';
import type { DictItem } from './data.d';

export interface DictListResponse {
  // 当前身份是否可维护业务字典。
  businessWritable?: boolean;
  // 字典接口返回的数据。
  data?: DictItem[];
  // 请求是否成功。
  success?: boolean;
}

export interface MutationResult {
  // 请求是否成功。
  success?: boolean;
  // 服务端反馈文本。
  message?: string;
}

/**
 * 查询字典主项。
 * 读取分类列表并保留服务端返回的可写资格。
 */
export const queryDicts = (params?: Record<string, unknown>) =>
  http.list<DictListResponse>(APIS.DICT_LIST, params).then((res) => ({
    ...res,
    data: (res.data ?? []).map((row) =>
      normalizeDict(row as DictItem & Record<string, unknown>),
    ),
  }));

/**
 * 读取字典详情。
 * 按标识加载主项及关联明细。
 */
export const getDict = (id: string, category?: DictItem['category']) =>
  http
    .list<{
      // 字典接口返回的数据。
      data?: DictItem;
      // 请求是否成功。
      success?: boolean;
    }>(`${APIS.DICT_GET}/${id}`, category ? { category } : undefined)
    .then((res) => ({
      ...res,
      data: res.data
        ? normalizeDict(res.data as DictItem & Record<string, unknown>)
        : undefined,
    }));

/**
 * 保存字典。
 * 按接口格式提交主项和明细。
 */
export const editDict = (data: Partial<DictItem>) =>
  http.post<MutationResult>(APIS.DICT_EDIT, {
    id: data.id,
    revision: data.revision,
    type: data.type,
    code: data.code,
    name: data.name,
    remark: data.remark,
    sort: data.sort,
    lines: data.lines,
    ...(data.id ? { category: data.category } : {}),
    frozen: enabledStatusToFrozen(data.status),
  });

/**
 * 删除字典。
 * 通过删除接口提交目标字典标识。
 */
export const deleteDict = (id: string) =>
  http.del<MutationResult>(`${APIS.DICT_DEL}/${encodeURIComponent(id)}`);

/**
 * 规范字典数据。
 * 将服务端字段整理为主项与明细的展示结构。
 */
function normalizeDict(row: DictItem & Record<string, unknown>): DictItem {
  return {
    ...row,
    id: row.id != null ? String(row.id) : row.id,
    status: row.status ?? frozenToEnabledStatus(row.frozen as never),
    lines: (row.lines ?? []).map((line) => ({
      ...line,
      id: line.id != null ? String(line.id) : line.id,
    })),
  };
}
