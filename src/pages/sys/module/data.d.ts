import type { RecordAudit } from '@/components/RecordAuditFields';

/** 模块状态：0000 启用、0001 停用、9999 系统模块 */
export type ModuleStatus = '0000' | '0001' | '9999';

export interface ModuleResource extends RecordAudit {
  // 模块资源标识。
  id?: string;
  // 所属主记录标识。
  mainId?: string;
  // 模块资源编码。
  code?: string;
  // 菜单内的操作权限键。
  actionKey?: string | null;
  // 节点排序值。
  sort?: number;
  // 资源说明。
  resourceDesc: string;
  // 资源请求路径。
  resourceUrl: string;
  // 资源类型编码。
  resourceType?: string;
}

export interface ModuleItem extends RecordAudit {
  // 模块标识。
  id: string;
  // 模块名称。
  name: string;
  // 模块编码。
  code?: string;
  // 模块对应的前端路径。
  path?: string;
  // 前端路由地址。
  routeUrl?: string;
  // 模块图标名称。
  icon?: string;
  // 上级节点标识。
  parentId?: string;
  // 上级节点名称。
  parentName?: string;
  // 同级条目展示顺序。
  orders?: number | string;
  // 冻结状态，9999 表示只读。
  frozen?: 0 | 1 | 9999;
  // 模块状态。
  status?: ModuleStatus;
  // 备注内容。
  remark?: string;
  // 是否为叶子节点。
  isLeaf?: boolean;
  // 模块包含的资源。
  resources?: ModuleResource[];
  // 模块的直接下级。
  children?: ModuleItem[];
}
