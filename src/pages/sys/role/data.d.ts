import type { RecordAudit } from '@/components/RecordAuditFields';

/** 角色冻结状态：0 启用、1 锁定、9999 系统只读 */
export type RoleFrozen = 0 | 1 | 9999;

export interface RoleItem extends RecordAudit {
  // 角色标识。
  id: string;
  // 角色名称。
  name: string;
  // 角色编码。
  code?: string;
  // 备注内容。
  remark?: string;
  // 冻结状态，9999 表示只读。
  frozen?: RoleFrozen;
  // 角色状态。
  status?: string;
  /** 数据权限范围，字典类型 DATA_SCOPE */
  dataScope?: string;
  /** 当 dataScope=0003 时，限定的部门 id 列表（后端用逗号串） */
  dataOrgIds?: string | string[];
  /** 指定岗位读取资格，仅十进制字符串 ID 数组。 */
  dataPostIds?: string[];
  /** 兼容旧字段：数据权限类型 */
  dataPermissionType?: string;
  /** 兼容旧字段：当 dataPermissionType=0003 时，限定的部门 id 列表 */
  dataPermissionDeptid?: string | string[];
}

export interface RolePostItem {
  // 岗位标识。
  id: string;
  // 岗位显示名称。
  title?: string;
  // 冻结状态，9999 表示只读。
  frozen?: number;
  // 岗位的直接下级。
  children?: RolePostItem[] | null;
}

export interface RoleListResponse {
  // 角色列表及总条数。
  data?: {
    // 分页结果中的记录集合。
    list?: RoleItem[];
    // 符合查询条件的总条数。
    total?: number;
  };
  // 符合查询条件的总条数。
  total?: number;
  // 请求是否成功。
  success?: boolean;
}

export interface RoleResource {
  // 菜单内的操作权限键。
  actionKey?: string | null;
  // 模块资源标识。
  id: string;
  // 资源说明。
  resourceDesc: string;
  // 资源请求路径。
  resourceUrl?: string;
  // 模块资源编码。
  code?: string;
  // 资源类型编码。
  resourceType?: string;
  // 是否处于选中状态。
  checked?: number;
}

export interface RoleModuleNode {
  // 授权模块标识。
  id: string;
  // 授权模块名称。
  name: string;
  // 模块包含的资源。
  resources?: RoleResource[];
  // 授权模块的直接下级。
  children?: RoleModuleNode[];
}

export interface RoleModuleResponse {
  // 角色接口返回的数据。
  data?: {
    // 可授权模块集合。
    modules?: RoleModuleNode[];
    // 角色已选模块标识集合。
    checked?: string[];
    // 按模块记录勾选的资源。
    checkedResource?: Record<string, string[]>;
  };
  // 请求是否成功。
  success?: boolean;
}

export interface RoleUserItem {
  // 授权用户标识。
  id: string;
  // 授权用户名称。
  name?: string;
  // 登录账号。
  account?: string;
  // 所属部门名称。
  deptName?: string;
  // 联系电话。
  tel?: string;
}

export interface RoleUserResponse {
  // 角色接口返回的数据。
  data?: {
    // 角色关联用户集合。
    users?: RoleUserItem[];
    // 已分配该角色的用户标识集合。
    checked?: string[];
  };
  // 请求是否成功。
  success?: boolean;
}
