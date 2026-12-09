import type { RecordAudit } from '@/components/RecordAuditFields';

/** 组织（部门）状态：0000 停用、0001 启用、9999 系统部门 */
export type OrgStatus = '0000' | '0001' | '9999';

export interface OrgItem extends RecordAudit {
  // 部门标识。
  id: string;
  // 部门名称。
  name: string;
  // 部门编码。
  code?: string;
  // 上级节点标识。
  parentId?: string;
  // 上级节点名称。
  parentName?: string;
  // 同级条目展示顺序。
  orders?: number;
  // 冻结状态，9999 表示只读。
  frozen?: 0 | 1 | 9999;
  // 部门状态。
  status?: OrgStatus;
  // 备注内容。
  remark?: string;
  // 是否为叶子节点。
  isLeaf?: boolean;
  // 部门的直接下级。
  children?: OrgItem[];
}
