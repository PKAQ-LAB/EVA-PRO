export type BackendFrozen = 0 | 1 | 9999;
export type FrontStatus = '0000' | '0001' | '9999';

type TreeNode = {
  // 记录标识。
  id?: string | number;
  // 上级节点标识。
  pid?: string | number;
  // 上级节点标识。
  parentId?: string | number;
  // 上级节点名称。
  parentName?: string;
  // 节点排序值。
  sort?: number | string;
  // 同级条目展示顺序。
  orders?: number | string;
  // 冻结状态，9999 表示只读。
  frozen?: BackendFrozen;
  // 当前状态标记。
  status?: string;
  // 是否已锁定。
  locked?: string;
  // 接口返回的叶子节点标记。
  isleaf?: boolean;
  // 是否为叶子节点。
  isLeaf?: boolean;
  // 树节点的直接下级。
  children?: TreeNode[];
};

/**
 * 统一树节点标识。
 * 把有效标识转换为字符串，避免数值和文本比较失配。
 */
const normalizeTreeId = (value?: string | number) =>
  value != null ? String(value) : undefined;

/**
 * 换算启用状态。
 * 保留只读编码，并把冻结标记映射到前端状态。
 */
export const frozenToEnabledStatus = (frozen?: BackendFrozen): FrontStatus => {
  // 保留服务端只读标记。
  if (frozen === 9999) return '9999';
  return frozen === 1 ? '0001' : '0000';
};

/**
 * 换算部门状态。
 * 组织与模块的启停编码相反，冻结部门对应 0000，启用对应 0001。
 */
export const frozenToOrgStatus = (frozen?: BackendFrozen): FrontStatus => {
  // 组织状态转换时保留只读语义。
  if (frozen === 9999) return '9999';
  return frozen === 1 ? '0000' : '0001';
};

/**
 * 换算锁定标记。
 * 把锁定选择映射为后台冻结数值。
 */
export const lockedToFrozen = (status?: FrontStatus): BackendFrozen =>
  status === '0001' ? 1 : 0;

/**
 * 提交启用状态。
 * 按服务端冻结标记的约定转换界面选项。
 */
export const enabledStatusToFrozen = (status?: FrontStatus): BackendFrozen =>
  status === '0001' ? 1 : 0;

/**
 * 提交部门状态。
 * 将停用编码 0000 转为冻结标记，其余编码按未冻结提交。
 */
export const orgStatusToFrozen = (status?: FrontStatus): BackendFrozen =>
  status === '0000' ? 1 : 0;

/**
 * 转换分页请求。
 * 让表格当前页和每页条数匹配后端参数。
 */
export const normalizePageParams = (params?: Record<string, unknown>) => {
  // 未传查询条件时不生成分页参数。
  if (!params) return undefined;
  const { current, pageSize, ...rest } = params;
  return {
    ...rest,
    pageNo: current ?? (rest.pageNo as unknown) ?? 1,
    pageSize: pageSize ?? (rest.pageSize as unknown) ?? 20,
  };
};

/**
 * 转换分页结果。
 * 从服务端响应提取表格需要的记录和总数。
 */
export const normalizePageData = <T>(data: unknown) => {
  const page = data as
    | {
        // 当前记录集合。
        records?: T[];
        // 符合查询条件的总条数。
        total?: number;
        // 分页结果中的记录集合。
        list?: T[];
      }
    | T[]
    | undefined;

  // 兼容不带分页外层的数组结果。
  if (Array.isArray(page)) return { list: page, total: page.length };
  const list = page?.records ?? page?.list ?? [];
  return { list, total: page?.total ?? list.length };
};

/**
 * 规范树形响应。
 * 统一节点标识和子树结构，避免同一节点重复显示。
 */
export const normalizeTree = <T extends TreeNode>(
  rows: T[] | undefined,
  statusMapper: (frozen?: BackendFrozen) => FrontStatus = frozenToEnabledStatus,
  ancestorIds = new Set<string>(),
  seenIds = new Set<string>(),
): T[] => {
  return (rows ?? []).flatMap((row) => {
    const pid = normalizeTreeId(row.pid);
    const parentId = normalizeTreeId(row.parentId ?? row.pid);
    const id = normalizeTreeId(row.id);

    // 截断循环层级并去除重复节点。
    if (id && (ancestorIds.has(id) || seenIds.has(id))) return [];

    // 将有效标识登记到本轮去重集合。
    if (id) seenIds.add(id);

    const next = {
      ...row,
      id,
      pid,
      parentId,
      orders: row.orders ?? row.sort,
      status: row.status ?? statusMapper(row.frozen),
      locked: row.locked ?? frozenToEnabledStatus(row.frozen),
      isLeaf: row.isLeaf ?? row.isleaf,
    } as T;

    // 为子节点传递独立的祖先路径。
    if (row.children) {
      const nextAncestorIds = new Set(ancestorIds);

      // 把当前标识纳入下级循环检测。
      if (id) nextAncestorIds.add(id);
      next.children = normalizeTree(
        row.children,
        statusMapper,
        nextAncestorIds,
        seenIds,
      ) as T['children'];
    }
    return [next];
  });
};

/**
 * 生成树节点提交参数。
 * 把前端树字段转换为后端保存格式。
 */
export const toBackendTreePayload = <T extends TreeNode>(
  row: T,
  statusField: 'status' | 'locked' = 'status',
  statusToFrozen: (status?: FrontStatus) => BackendFrozen = orgStatusToFrozen,
) => {
  const { parentId, orders, status, locked, isLeaf, children, ...rest } = row;
  const frontendStatus = (statusField === 'locked' ? locked : status) as
    | FrontStatus
    | undefined;
  return {
    ...rest,
    pid: parentId,
    sort: orders,
    frozen:
      statusField === 'locked'
        ? lockedToFrozen(frontendStatus)
        : statusToFrozen(frontendStatus),
    isleaf: isLeaf,
  };
};
