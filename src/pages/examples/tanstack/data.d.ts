export interface LocalRecordValues {
  // 本地记录名称。
  name: string;
  // 本地记录编码。
  code: string;
  // 本地记录状态。
  status: 'enabled' | 'disabled';
  // 备注内容。
  remark: string;
}

export interface LocalRecord extends LocalRecordValues {
  // 本地记录标识。
  id: string;
}
