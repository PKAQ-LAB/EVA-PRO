/** 账号锁定状态：0000 正常、0001 锁定、9999 系统用户 */
export type AccountLockStatus = '0000' | '0001' | '9999';

export interface AccountRoleRef {
  // 用户角色标识。
  id: string;
  // 用户角色名称。
  name?: string;
}

export interface AssignedRole {
  // 已授角色标识。
  id: string;
  // 已授角色名称。
  name: string | null;
  // 已授角色编码。
  code: string | null;
  // 冻结状态，9999 表示只读。
  frozen: 0 | 1 | 9999 | null;
}

export interface AccountItem {
  // 用户标识。
  id?: string;
  // 登录账号。
  account: string;
  // 用户名称。
  name: string;
  // 联系电话。
  tel?: string;
  // 电子邮箱。
  email?: string;
  // 所属部门标识。
  deptId?: string;
  // 所属部门名称。
  deptName?: string;
  // 用户头像地址。
  avatar?: string;
  // 登录密码。
  password?: string;
  // 再次输入的密码。
  repassword?: string;
  // 备注内容。
  remark?: string;
  // 冻结状态，9999 表示只读。
  frozen?: 0 | 1 | 9999;
  // 账号锁定状态编码。
  locked?: AccountLockStatus;
  // 账号关联的角色引用。
  roles?: AccountRoleRef[];
  // 用户关联的角色标识集合。
  roleIds?: string[];
  // 已分配的角色资料。
  assignedRoles?: AssignedRole[];
  // 创建人。
  createBy?: string;
  // 创建时间。
  utcCreate?: string;
  // 最后修改人。
  modifyBy?: string;
  // 最后修改时间。
  utcModify?: string;
}

export interface OrgNode {
  // 部门标识。
  id: string;
  // 部门树节点显示名称。
  title: string;
  // 上级节点标识。
  parentId?: string;
  // 部门的直接下级。
  children?: OrgNode[];
}

export interface RoleItem {
  // 角色标识。
  id: string;
  // 角色名称。
  name: string;
  // 冻结状态，9999 表示只读。
  frozen?: 0 | 1 | 9999 | null;
}
