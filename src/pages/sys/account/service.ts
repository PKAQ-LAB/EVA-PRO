import APIS from '@/apis';
import http from '@/utils/http';
import {
  frozenToEnabledStatus,
  normalizePageData,
  normalizePageParams,
  normalizeTree,
} from '../adapter';
import { normalizeFrozen } from '../status';
import type {
  AccountItem,
  AccountLockStatus,
  AccountRoleRef,
  OrgNode,
  RoleItem,
} from './data.d';

export interface AccountListResponse {
  // 用户接口返回的数据。
  data?: AccountItem[];
  // 符合查询条件的总条数。
  total?: number;
  // 请求是否成功。
  success?: boolean;
}

export interface OrgListResponse {
  // 组织树候选节点。
  data?: OrgNode[];
  // 请求是否成功。
  success?: boolean;
}

export interface RoleListResponse {
  // 角色列表及总条数。
  data?: {
    // 分页结果中的记录集合。
    list?: RoleItem[];
    // 符合查询条件的总条数。
    total?: number;
  };
  // 请求是否成功。
  success?: boolean;
}

export interface MutationResult {
  // 请求是否成功。
  success?: boolean;
  // 服务端反馈文本。
  message?: string;
  // 用户接口返回的数据。
  data?: unknown;
}

/**
 * 分页查询用户。
 * 统一前端分页参数和服务端列表结果。
 */
export const queryAccountList = (params: Record<string, unknown>) =>
  http
    .list<{
      // 用户接口返回的数据。
      data?: unknown;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ACCOUNT_LIST, normalizePageParams(params))
    .then((res) => {
      const page = normalizePageData<AccountItem>(res.data);
      return {
        ...res,
        data: page.list.map((row) => normalizeAccount(row)),
        total: page.total,
      };
    });

/**
 * 获取用户档案。
 * 按用户标识读取详情并统一部门和角色字段。
 */
export const getAccount = (id: string) =>
  http
    .get<{
      // 用户接口返回的数据。
      data?: AccountItem;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ACCOUNT_GET, id)
    .then((res) => ({ ...res, data: res.data && normalizeAccount(res.data) }));

/**
 * 保存用户档案。
 * 将表单字段转换为服务端接受的用户参数。
 */
export const editAccount = (data: Partial<AccountItem>) =>
  http.post<MutationResult>(APIS.ACCOUNT_EDIT, {
    ...Object.fromEntries(
      Object.entries(data).filter(
        ([key]) =>
          ![
            'assignedRoles',
            'createBy',
            'utcCreate',
            'modifyBy',
            'utcModify',
            'createId',
            'modifyId',
            'deptName',
          ].includes(key),
      ),
    ),
    code: data.account,
    frozen: data.locked === '0001' ? 1 : 0,
    roleIds: data.roles?.map((role) => role.id),
  });

/**
 * 删除用户。
 * 将待删除的用户标识集合交给删除接口。
 */
export const deleteAccounts = (ids: string[]) =>
  http.post<MutationResult>(APIS.ACCOUNT_DEL, { param: ids });

/**
 * 更新用户锁定状态。
 * 只传用户标识集合，由后台根据账号当前状态执行切换。
 */
export const lockAccounts = (ids: string[], _status: AccountLockStatus) =>
  http.post<MutationResult>(APIS.ACCOUNT_LOCK, { param: ids });

/**
 * 保存用户角色关系。
 * 将用户标识和所选角色集合一起提交。
 */
export const grantAccountRoles = (id: string, roles: AccountRoleRef[]) =>
  http.post<MutationResult>(APIS.ACCOUNT_GRANT, {
    userId: id,
    roleIds: roles.map((role) => role.id),
  });

/**
 * 检查用户唯一性。
 * 将待校验字段和原记录标识传给唯一性接口。
 */
export const checkAccountUnique = (account: string, id?: string) =>
  http.post<MutationResult>(APIS.ACCOUNT_CHECKUNIQUE, { account, id });

/**
 * 查询部门树。
 * 读取组织层级并统一树节点格式。
 */
export const queryOrgs = () =>
  http.list<OrgListResponse>(APIS.ORG_LIST).then((res) => {
    // 组织接口必须返回有效列表。
    if (res.success === false || !Array.isArray(res.data))
      throw new Error('部门列表加载失败');
    return {
      ...res,
      data: normalizeTree(res.data).map((row) =>
        normalizeOrgNode(row as Partial<OrgNode> & Record<string, unknown>),
      ),
    };
  });

/**
 * 查询角色列表。
 * 按当前查询范围加载可见角色。
 */
export const queryRoles = () =>
  http
    .list<{
      // 用户接口返回的数据。
      data?: unknown;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ROLE_LIST, normalizePageParams({ current: 1, pageSize: 200 }))
    .then((res) => {
      const data = res.data as
        | {
            // 当前记录集合。
            records?: unknown;
            // 分页结果中的记录集合。
            list?: unknown;
          }
        | undefined;

      // 拒绝无法解析的角色列表响应。
      if (
        res.success === false ||
        !(
          Array.isArray(data) ||
          Array.isArray(data?.records) ||
          Array.isArray(data?.list)
        )
      ) {
        throw new Error('角色列表加载失败');
      }
      const page = normalizePageData<RoleItem>(res.data);
      return {
        ...res,
        data: {
          list: page.list.map((role) => ({
            ...role,
            id: role.id != null ? String(role.id) : role.id,
          })),
          total: page.total,
        },
      };
    });

/**
 * 转换用户详情。
 * 协调部门标识、角色集合与锁定状态的表示方式。
 */
function normalizeAccount(row: AccountItem) {
  const record = row as AccountItem & Record<string, unknown>;

  // 已授角色标识必须使用数组。
  if (Object.hasOwn(record, 'roleIds') && !Array.isArray(record.roleIds))
    throw new Error('已分配角色数据格式错误');
  const refs = new Map(
    (row.roles ?? []).map((role) => [String(role.id), role]),
  );
  const roles = Array.isArray(record.roleIds)
    ? record.roleIds.map((id: string | number) => ({
        ...refs.get(String(id)),
        id: String(id),
      }))
    : (row.roles ?? []).map((role) => ({ ...role, id: String(role.id) }));
  return {
    ...row,
    id: row.id != null ? String(row.id) : row.id,
    frozen: normalizeFrozen(record.frozen),
    locked: row.locked ?? frozenToEnabledStatus(record.frozen as never),
    roleIds: Array.isArray(record.roleIds)
      ? record.roleIds.map(String)
      : undefined,
    assignedRoles: Array.isArray(record.assignedRoles)
      ? record.assignedRoles.map((role) => ({ ...role, id: String(role.id) }))
      : undefined,
    roles,
  } as AccountItem;
}

/**
 * 转换部门选项。
 * 统一组织节点标识及子节点字段。
 */
function normalizeOrgNode(
  row: Partial<OrgNode> & Record<string, unknown>,
): OrgNode {
  return {
    ...row,
    id: String(row.id ?? ''),
    title: row.title ?? (row.name as string) ?? '',
    children: row.children?.map((child) =>
      normalizeOrgNode(child as Partial<OrgNode> & Record<string, unknown>),
    ),
  };
}
