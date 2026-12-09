import type { DictItem } from './data.d';

/**
 * 识别只读字典。
 * 综合分类、只读标志和状态判断能否维护。
 */
export const isReadonlyDict = (item: Partial<DictItem>) =>
  item.category !== 'BUSINESS' ||
  item.readOnly !== false ||
  item.status === '9999' ||
  item.frozen === 9999;

/**
 * 确定字典标识。
 * 提取可用于区分当前字典的身份信息。
 */
export const dictIdentity = (item: Partial<DictItem>) =>
  `${item.category ?? 'unclassified'}:${item.id ?? ''}`;

/**
 * 校验字典分类。
 * 只接受已约定的系统和业务分类。
 */
export const hasCategory = (item: Partial<DictItem>) =>
  item.category === 'SYSTEM' || item.category === 'BUSINESS';

/**
 * 核对字典响应完整性。
 * 避免缺失写入资格或只读标志时错误开放编辑。
 */
export const completeContract = (data: DictItem[], capability: unknown) =>
  typeof capability === 'boolean' &&
  data.every(
    (item) => hasCategory(item) && typeof item.readOnly === 'boolean',
  ) &&
  new Set(data.map(dictIdentity)).size === data.length;

export interface DictRow extends Partial<DictItem> {
  // 字典标识。
  id: string;
  // 是否为仅展示的分类节点。
  virtual?: true;
  // 字典的直接下级。
  children?: DictRow[];
}

/**
 * 展示树从平数组复制生成，虚根从不作为业务记录提交。
 * 从字典接口结果中取得可供分组展示的集合。
 */
export function dictionaryRows(
  data: DictItem[],
  grouped: boolean,
  search = '',
): DictRow[] {
  const filtered = data.filter(
    (item) =>
      !search || item.name?.includes(search) || item.code?.includes(search),
  );

  // 平铺展示时不创建虚拟分类。
  if (!grouped) return filtered.map((item) => ({ ...item }));
  return (['SYSTEM', 'BUSINESS'] as const).map((category) => ({
    id: `category:${category}`,
    category,
    virtual: true,
    name: category === 'SYSTEM' ? '系统字典' : '业务字典',
    children: filtered
      .filter((item) => item.category === category)
      .map((item) => ({ ...item })),
  }));
}
