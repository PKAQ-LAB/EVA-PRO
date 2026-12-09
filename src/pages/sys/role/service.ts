import APIS from '@/apis';
import http from '@/utils/http';
import { normalizePageData, normalizePageParams } from '../adapter';
import type {
  RoleFrozen,
  RoleItem,
  RoleModuleNode,
  RoleModuleResponse,
  RolePostItem,
  RoleUserResponse,
} from './data.d';

export interface MutationResult {
  // 请求是否成功。
  success?: boolean;
  // 服务端反馈文本。
  message?: string;
  // 角色接口返回的数据。
  data?: unknown;
}

/**
 * 转换角色查询参数。
 * 将前端筛选项和分页值整理为角色列表条件。
 */
const normalizeRoleListParams = (params: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(normalizePageParams(params) ?? {}).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );

/**
 * 查询角色列表。
 * 按当前查询范围加载可见角色。
 */
export const queryRoles = (params: Record<string, unknown>) =>
  http
    .list<{
      // 角色接口返回的数据。
      data?: unknown;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ROLE_LIST, normalizeRoleListParams(params))
    .then((res) => {
      const page = normalizePageData<RoleItem>(res.data);
      return {
        ...res,
        data: {
          list: page.list.map((row) => normalizeRole(row)),
          total: page.total,
        },
        total: page.total,
      };
    });

/**
 * 获取角色详情。
 * 读取所选角色并统一数据范围的表示方式。
 */
export const getRole = (id: string) =>
  http
    .get<{
      // 角色接口返回的数据。
      data?: RoleItem;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ROLE_GET, id)
    .then((res) => ({ ...res, data: res.data && normalizeRole(res.data) }));

/**
 * 保存角色配置。
 * 将角色资料及适用的数据权限范围一起提交。
 */
export const saveRole = async (
  data: Partial<RoleItem>,
  dataPermissionEnabled = true,
) => {
  // 未启用数据权限时从提交体移除范围字段。
  if (dataPermissionEnabled === false) {
    const body = { ...data };
    delete body.dataScope;
    delete body.dataOrgIds;
    delete body.dataPostIds;
    delete body.dataPermissionType;
    delete body.dataPermissionDeptid;
    return http.post<MutationResult>(APIS.ROLE_SAVE, {
      ...body,
      frozen: normalizeFrozen(body.frozen),
    });
  }
  const dataScope = Object.hasOwn(data, 'dataScope')
    ? data.dataScope
    : data.dataPermissionType;

  // 开启后必须提供有效的数据范围编码。
  if (typeof dataScope !== 'string' || !dataScope.trim()) {
    throw new Error('请选择数据权限');
  }

  // 指定岗位时核对岗位集合与范围配置。
  if (
    dataScope === '0006' &&
    (Object.hasOwn(data, 'dataPostIds') || !data.id) &&
    (!data.dataPostIds?.length ||
      data.dataPostIds.some(
        (id) => typeof id !== 'string' || !/^[1-9]\d*$/.test(id),
      ))
  ) {
    throw new Error('请选择有效岗位');
  }
  return http.post<MutationResult>(APIS.ROLE_SAVE, {
    ...data,
    frozen: normalizeFrozen(data.frozen),
    dataScope,
    ...(Object.hasOwn(data, 'dataPostIds')
      ? { dataPostIds: dataScope === '0006' ? data.dataPostIds : [] }
      : {}),
    dataOrgIds:
      dataScope === '0006'
        ? ''
        : Array.isArray(data.dataOrgIds)
          ? data.dataOrgIds.join(',')
          : data.dataOrgIds,
  });
};

/**
 * 查询授权候选岗位。
 * 读取指定岗位范围可使用的岗位集合。
 */
export const queryRolePosts = () =>
  http.list<{
    // 请求是否成功。
    success?: boolean;
    // 角色可选岗位列表。
    data?: RolePostItem[];
  }>(APIS.POST_LIST);

/**
 * 删除角色。
 * 将待删除的角色标识集合交给后台。
 */
export const deleteRoles = (ids: string[]) =>
  http.post<MutationResult>(APIS.ROLE_DEL, { param: ids });

/**
 * 切换角色锁定状态。
 * 将选中角色与目标冻结状态一起提交。
 */
export const lockRoles = (ids: string[], frozen: Exclude<RoleFrozen, 9999>) =>
  http.post<MutationResult>(APIS.ROLE_LOCK, {
    param: ids,
    frozen,
  });

/**
 * 检查角色唯一性。
 * 将待检查的角色编码提交给唯一性接口，原编码由表单跳过。
 */
export const checkRoleUnique = (code: string) =>
  http.post<MutationResult>(APIS.ROLE_CHECKUNIQUE, { code });

/**
 * 查询角色模块授权。
 * 读取角色可见的模块及已授权资源。
 */
export const listRoleModules = (roleId: string) =>
  http
    .list<
      RoleModuleResponse & {
        // 角色接口返回的数据。
        data?: unknown;
      }
    >(APIS.ROLE_LISTMOUDLE, {
      roleId,
    })
    .then((res) => ({ ...res, data: normalizeRoleModules(res.data) }));

/**
 * 保存角色模块授权。
 * 提交当前角色选中的模块和资源。
 */
export const saveRoleModules = (
  id: string,
  modules: Array<{
    // 所属模块标识。
    moduleId: string;
  }>,
  resources: Record<string, string[]>,
) =>
  http.post<MutationResult>(APIS.ROLE_SAVEMODULE, {
    roleId: id,
    // 后端授权参数仅接收资源ID，模块ID不能混入同一集合。
    resourceId: Array.from(
      new Set(modules.flatMap((module) => resources[module.moduleId] ?? [])),
    ),
  });

/**
 * 查询角色用户授权。
 * 读取当前角色关联的用户集合。
 */
export const listRoleUsers = (roleId: string, deptId?: string) =>
  http
    .list<
      RoleUserResponse & {
        // 角色接口返回的数据。
        data?: unknown;
      }
    >(APIS.ROLE_LISTUSER, {
      roleId,
      deptId,
    })
    .then((res) => ({ ...res, data: normalizeRoleUsers(res.data) }));

/**
 * 保存角色用户授权。
 * 提交角色标识与最终选择的用户集合。
 */
export const saveRoleUsers = (
  id: string,
  users: Array<{
    // 用户标识。
    userId: string;
  }>,
) =>
  http.post<MutationResult>(APIS.ROLE_SAVEUSER, {
    roleId: id,
    userId: users.map((user) => user.userId),
  });

/**
 * 转换角色资料。
 * 统一角色状态及部门、岗位范围字段。
 */
function normalizeRole(row: RoleItem) {
  const record = row as RoleItem & Record<string, unknown>;
  const frozen = normalizeFrozen(record.frozen);
  const dataScope = Object.hasOwn(record, 'dataScope')
    ? record.dataScope
    : record.dataPermissionType;
  const dataOrgIds = record.dataOrgIds ?? record.dataPermissionDeptid;
  return {
    ...row,
    id: row.id != null ? String(row.id) : row.id,
    frozen,
    status:
      row.status ?? (frozen === 9999 ? '9999' : frozen === 1 ? '0001' : '0000'),
    dataScope: typeof dataScope === 'string' ? dataScope : undefined,
    dataOrgIds:
      typeof dataOrgIds === 'string' && dataOrgIds
        ? dataOrgIds.split(',')
        : dataOrgIds,
  } as RoleItem;
}

/**
 * 规范冻结状态。
 * 识别锁定和只读值，其余按未锁定处理。
 */
function normalizeFrozen(value: unknown): RoleFrozen {
  // 兼容数字和文本表示的只读角色。
  if (value === 9999 || value === '9999') return 9999;

  // 统一角色锁定标识。
  if (value === 1 || value === '1') return 1;
  return 0;
}

/**
 * 转换角色模块授权。
 * 整理模块树和已选择资源的回显信息。
 */
function normalizeRoleModules(
  data: unknown,
): NonNullable<RoleModuleResponse['data']> {
  // 兼容直接返回模块数组的授权结果。
  if (Array.isArray(data)) {
    return {
      modules: deduplicateRoleModuleTree(data as RoleModuleNode[]),
      checked: [],
      checkedResource: {},
    };
  }
  const payload = (data || {}) as Record<string, unknown>;
  const modules =
    (payload.modules as RoleModuleNode[] | undefined) ??
    (payload.resources as RoleModuleNode[] | undefined) ??
    (payload.list as RoleModuleNode[] | undefined) ??
    [];
  const normalizedModules = deduplicateRoleModuleTree(modules);
  const selectedResources: Record<string, string[]> = {};

  /**
   * 收集已授权节点。
   * 从授权树提取勾选项对应的标识。
   */
  const collectSelected = (nodes: RoleModuleNode[]) => {
    // 逐个收集模块的勾选状态。
    for (const node of nodes) {
      selectedResources[node.id] = (node.resources ?? [])
        .filter((resource) => resource.checked === 1)
        .map((resource) => resource.id);

      // 下级模块沿用当前已选项集合。
      if (node.children) collectSelected(node.children);
    }
  };
  collectSelected(normalizedModules);
  return {
    modules: normalizedModules,
    checked: (
      ((payload.checked ?? payload.checkedModuleIds ?? payload.checkedIds) as
        | Array<string | number>
        | undefined) ?? []
    ).map(String),
    checkedResource:
      (payload.checkedResource as Record<string, string[]> | undefined) ??
      selectedResources,
  };
}

/**
 * 清理重复授权节点。
 * 按模块标识去重并保留下级授权结构。
 */
function deduplicateRoleModuleTree(
  modules: RoleModuleNode[],
  seenIds = new Set<string>(),
): RoleModuleNode[] {
  return modules.flatMap((module) => {
    const id = String(module.id);

    // 过滤树中重复出现的同一模块。
    if (seenIds.has(id)) return [];
    seenIds.add(id);

    const next = {
      ...module,
      id,
      resources: module.resources?.map((resource) => ({
        ...resource,
        id: String(resource.id),
      })),
    };

    // 递归整理可用的子模块。
    if (module.children) {
      next.children = deduplicateRoleModuleTree(module.children, seenIds);
    }
    return [next];
  });
}

/**
 * 转换角色用户授权。
 * 统一已授权人员的标识和展示字段。
 */
function normalizeRoleUsers(
  data: unknown,
): NonNullable<RoleUserResponse['data']> {
  // 兼容直接返回用户数组的授权结果。
  if (Array.isArray(data)) {
    return { users: data as never[], checked: [] };
  }
  const payload = (data || {}) as Record<string, unknown>;
  return {
    users:
      ((payload.users ?? payload.records ?? payload.list) as
        | never[]
        | undefined) ?? [],
    checked:
      (
        (payload.checked ?? payload.checkedUser ?? payload.checkedIds) as
          | Array<string | number>
          | undefined
      )?.map(String) ?? [],
  };
}
