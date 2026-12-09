import type { LocalRecord, LocalRecordValues } from './data.d';
import { validateValues } from './rules';

export const storageKey = 'eva.examples.tanstack.records.v1';
export const recordsQueryKey = [
  'examples',
  'tanstack',
  'local-records',
] as const;

const examples: LocalRecord[] = Array.from({ length: 12 }, (_, index) => ({
  id: `example-${index + 1}`,
  name: `示例记录 ${index + 1}`,
  code: `DEMO_${String(index + 1).padStart(2, '0')}`,
  status: index % 3 === 0 ? 'disabled' : 'enabled',
  remark: '本地示例',
}));

/**
 * 读取本地示例记录。
 * 解析浏览器存储中的记录集合。
 */
function readRecords(): LocalRecord[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storageKey);
  } catch {
    throw new Error('无法读取本地记录，请检查浏览器存储权限');
  }

  // 首次使用时复制示例数据。
  if (raw === null) return examples.map((record) => ({ ...record }));
  try {
    const parsed: unknown = JSON.parse(raw);

    // 本地记录必须以数组保存。
    if (!Array.isArray(parsed)) throw new Error();
    const ids = new Set<string>();
    const codes = new Set<string>();
    return parsed.map((row: unknown) => {
      // 逐行检查记录结构。
      if (!row || typeof row !== 'object') throw new Error();
      const record = row as Record<string, unknown>;

      // 拒绝字段类型或标识不完整的记录。
      if (
        typeof record.id !== 'string' ||
        !record.id ||
        typeof record.name !== 'string' ||
        typeof record.code !== 'string' ||
        typeof record.remark !== 'string' ||
        (record.status !== 'enabled' && record.status !== 'disabled')
      )
        throw new Error();
      const value: LocalRecord = {
        id: record.id,
        name: record.name,
        code: record.code,
        status: record.status,
        remark: record.remark,
      };
      const code = value.code.trim().toLowerCase();

      // 阻止无效数据和重复标识进入列表。
      if (
        Object.keys(validateValues(value)).length ||
        ids.has(value.id) ||
        codes.has(code)
      )
        throw new Error();
      ids.add(value.id);
      codes.add(code);
      return value;
    });
  } catch {
    throw new Error('本地记录格式异常，原数据已保留，请检查后重试');
  }
}

/**
 * 持久化示例记录。
 * 将更新后的记录集合序列化到浏览器存储。
 */
function writeRecords(records: LocalRecord[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(records));
  } catch {
    throw new Error('保存失败，浏览器存储不可用或空间不足');
  }
}

/**
 * 查询本地记录。
 * 从浏览器存储读取当前可用的数据。
 */
export async function listRecords() {
  return readRecords();
}

// shortcut: localStorage不提供跨窗口事务；需要多人同时编辑时改用事务存储。
/**
 * 保存本地记录。
 * 根据记录标识区分新增和更新。
 */
export async function saveRecord(values: LocalRecordValues, id?: string) {
  const errors = validateValues(values);
  const firstError = Object.values(errors)[0];

  // 保存前优先提示第一处校验错误。
  if (firstError) throw new Error(firstError);
  const records = readRecords();

  // 避免更新已被其他窗口删除的记录。
  if (id && !records.some((record) => record.id === id))
    throw new Error('记录已不存在，请刷新后重试');
  const code = values.code.trim();

  // 当前记录以外的编码不得重复。
  if (
    records.some(
      (record) =>
        record.id !== id &&
        record.code.trim().toLowerCase() === code.toLowerCase(),
    )
  )
    throw new Error('编码已存在，请使用其他编码');
  const next: LocalRecord = {
    id: id ?? crypto.randomUUID(),
    name: values.name.trim(),
    code,
    status: values.status,
    remark: values.remark.trim(),
  };
  const updated = id
    ? records.map((record) => (record.id === id ? next : record))
    : [...records, next];
  writeRecords(updated);
  return updated;
}

/**
 * 删除本地记录。
 * 从已保存集合移除匹配标识的条目。
 */
export async function deleteRecord(id: string) {
  const records = readRecords();

  // 目标已不存在时提示刷新列表。
  if (!records.some((record) => record.id === id))
    throw new Error('记录已不存在，请刷新后重试');
  const updated = records.filter((record) => record.id !== id);
  writeRecords(updated);
  return updated;
}
