import type { LocalRecordValues } from './data.d';

/**
 * 校验本地记录。
 * 在写入本地存储前检查表单字段。
 */
export function validateValues(values: LocalRecordValues) {
  const fields: Partial<Record<keyof LocalRecordValues, string>> = {};

  // 校验去除首尾空白后的名称长度。
  if (!values.name.trim() || values.name.trim().length > 50)
    fields.name = '请输入 1–50 个字符的名称';

  // 限制编码长度和可用字符。
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(values.code.trim()))
    fields.code = '编码限 1–32 位字母、数字、下划线或短横线';

  // 状态只接受启用或停用。
  if (!['enabled', 'disabled'].includes(values.status))
    fields.status = '请选择状态';

  // 限制备注输入长度。
  if (values.remark.length > 200) fields.remark = '备注不能超过 200 个字符';
  return fields;
}
