import APIS from '@/apis';
import http from '@/utils/http';
import {
  enabledStatusToFrozen,
  frozenToEnabledStatus,
  normalizeTree,
  toBackendTreePayload,
} from '../adapter';
import type { ModuleItem, ModuleStatus } from './data.d';

type BackendModuleItem = ModuleItem & Record<string, unknown>;

export interface ModuleListResponse {
  // 模块接口返回的数据。
  data?: ModuleItem[];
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
 * 选择可用文本。
 * 按候选顺序取符合要求的字符串。
 */
const firstString = (...values: unknown[]) =>
  values.find((value): value is string => typeof value === 'string' && !!value);

/**
 * 整理模块图标名。
 * 把图标的不同命名形式转换成统一表示。
 */
const normalizeIconName = (icon?: string) =>
  icon
    ?.replace(/(Outlined|Filled|TwoTone)$/u, '')
    .replace(/[_\s]+/gu, '-')
    .replace(/([A-Z]+)([A-Z][a-z])/gu, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/gu, '$1-$2')
    .toLowerCase();

/**
 * 适配模块字段。
 * 提取路由、图标及状态等展示值。
 */
const normalizeModuleFields = (
  rows: ModuleItem[] | undefined,
  parent?: ModuleItem,
): ModuleItem[] =>
  (rows ?? []).map((row) => {
    const record = row as BackendModuleItem;
    const name = firstString(
      record.name,
      record.title,
      record.moduleName,
      record.menuName,
      record.resourceName,
    );
    const code = firstString(record.code);
    const routeUrl = firstString(
      record.routeUrl,
      record.routeurl,
      record.url,
      record.router,
    );
    const icon = normalizeIconName(
      firstString(
        record.icon,
        record.iconCls,
        record.iconcls,
        record.iconFont,
        record.iconfont,
      ),
    );
    const parentName = firstString(
      record.parentName,
      record.pname,
      record.pName,
      record.parentTitle,
      record.parentModuleName,
      parent?.name,
    );
    const next: ModuleItem = {
      ...row,
      ...(name ? { name } : {}),
      ...(code ? { code } : {}),
      ...(routeUrl ? { routeUrl } : {}),
      ...(icon ? { icon } : {}),
      ...(parentName ? { parentName } : {}),
    };

    // 仅为实际存在的下级生成子树。
    if (Array.isArray(row.children) && row.children.length > 0) {
      next.children = normalizeModuleFields(row.children, next);
    }

    return next;
  });

/**
 * 转换模块集合。
 * 统一各层模块字段并整理树形结构。
 */
const normalizeModules = (rows: ModuleItem[] | undefined) =>
  normalizeModuleFields(normalizeTree(rows, frozenToEnabledStatus));

/**
 * 查询模块树。
 * 读取模块层级并转换为前端节点。
 */
export const queryModules = (params?: Record<string, unknown>) =>
  http.list<ModuleListResponse>(APIS.MODULE_LIST, params).then((res) => ({
    ...res,
    data: normalizeModules(res.data),
  }));

/**
 * 获取模块详情。
 * 根据模块标识读取基础信息和资源配置。
 */
export const getModule = (id: string) =>
  http
    .get<{
      // 模块接口返回的数据。
      data?: ModuleItem;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.MODULE_GET, id)
    .then((res) => ({
      ...res,
      data: res.data ? normalizeModules([res.data])[0] : undefined,
    }));

/**
 * 保存模块。
 * 按接口约定整理模块及资源字段后提交。
 */
export const editModule = (data: Partial<ModuleItem>) => {
  const { path: _path, ...editableData } = data;
  return http.post<MutationResult>(
    APIS.MODULE_EDIT,
    toBackendTreePayload(
      editableData as ModuleItem,
      'status',
      enabledStatusToFrozen,
    ),
  );
};

/**
 * 删除模块。
 * 把选中的模块标识交给删除接口。
 */
export const deleteModules = (ids: string[]) =>
  http.post<MutationResult>(APIS.MODULE_DEL, { param: ids });

/**
 * 切换模块状态。
 * 按后台状态编码提交启停变更。
 */
export const switchModuleStatus = (id: string, status: ModuleStatus) =>
  http.post<MutationResult>(APIS.MODULE_STATUS, {
    param: [id],
    frozen: enabledStatusToFrozen(status),
  });

/**
 * 保存模块顺序。
 * 提交模块原排序和目标排序。
 */
export const sortModules = (row: {
  // 模块标识。
  id: string;
  // 调整前的排序值。
  oldSort?: number | string;
  // 调整后的排序值。
  newSort?: number | string;
}) => http.post<MutationResult>(APIS.MODULE_SORT, row);

/**
 * 核对模块唯一性。
 * 用当前标识区分自身与其他同编码模块。
 */
export const checkModuleUnique = (
  code: string,
  parentId?: string,
  id?: string,
) =>
  http.post<MutationResult>(APIS.MODULE_CHECKUNIQUE, {
    id,
    pid: parentId,
    code,
  });
