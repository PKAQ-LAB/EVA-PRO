import APIS from '@/apis';
import http from '@/utils/http';
import {
  frozenToOrgStatus,
  normalizeTree,
  orgStatusToFrozen,
  toBackendTreePayload,
} from '../adapter';
import type { OrgItem, OrgStatus } from './data.d';

export interface OrgListResponse {
  // 部门接口返回的数据。
  data?: OrgItem[];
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
 * 查询部门树。
 * 读取组织层级并统一树节点格式。
 */
export const queryOrgs = (params?: Record<string, unknown>) =>
  http.list<OrgListResponse>(APIS.ORG_LIST, params).then((res) => ({
    ...res,
    data: normalizeTree(res.data, frozenToOrgStatus) as OrgItem[],
  }));

/**
 * 获取组织详情。
 * 按标识装载指定部门及其上级信息。
 */
export const getOrg = (id: string) =>
  http
    .get<{
      // 部门接口返回的数据。
      data?: OrgItem;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ORG_GET, id)
    .then((res) => ({
      ...res,
      data: res.data
        ? (normalizeTree([res.data], frozenToOrgStatus)[0] as OrgItem)
        : res.data,
    }));

/**
 * 保存组织。
 * 把部门层级和状态转换为接口字段后提交。
 */
export const editOrg = (data: Partial<OrgItem>) =>
  http.post<MutationResult>(
    APIS.ORG_EDIT,
    toBackendTreePayload(data as OrgItem),
  );

/**
 * 删除组织。
 * 将确认删除的部门标识集合发送到后台。
 */
export const deleteOrgs = (ids: string[]) =>
  http.post<MutationResult>(APIS.ORG_DEL, { param: ids });

/**
 * 切换组织状态。
 * 转换部门状态并提交启停变更。
 */
export const switchOrgStatus = (id: string, status: OrgStatus) =>
  http.post<MutationResult>(APIS.ORG_STATUS, {
    param: [id],
    frozen: orgStatusToFrozen(status),
  });

/**
 * 保存部门顺序。
 * 提交同级部门的位置变化。
 */
export const sortOrgs = (row: {
  // 部门标识。
  id: string;
  // 调整前的排序值。
  oldSort?: number | string;
  // 调整后的排序值。
  newSort?: number | string;
}) => http.post<MutationResult>(APIS.ORG_SORT, row);

/**
 * 核对组织唯一性。
 * 检查当前组织编码是否已被其他节点使用。
 */
export const checkOrgUnique = (code: string, parentId?: string, id?: string) =>
  http.post<MutationResult>(APIS.ORG_CHECKUNIQUE, {
    id,
    pid: parentId,
    code,
  });
