import type { FrontStatus } from '../adapter';

export interface DictLine {
  // 字典明细标识。
  id?: string;
  // 字典明细编码。
  keyName: string;
  // 字典明细描述。
  keyValue: string;
  // 同级条目展示顺序。
  orders?: string | number;
  // 冻结状态，9999 表示只读。
  frozen?: number;
  // 备注内容。
  remark?: string;
}

export interface DictItem {
  // 字典所属分类。
  category?: 'SYSTEM' | 'BUSINESS' | null;
  // 是否只允许查看。
  readOnly?: boolean;
  // 记录修订版本。
  revision?: number;
  // 字典标识。
  id: string;
  // 条目类型。
  type?: string;
  // 字典编码。
  code?: string;
  // 字典名称。
  name?: string;
  // 备注内容。
  remark?: string;
  // 字典状态。
  status?: FrontStatus;
  // 冻结状态，9999 表示只读。
  frozen?: number;
  // 节点排序值。
  sort?: string | number;
  // 主记录下的明细集合。
  lines?: DictLine[];
}
