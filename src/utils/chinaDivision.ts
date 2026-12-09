import hkMoTwSource from 'china-division/dist/HK-MO-TW.json';
import pcaSource from 'china-division/dist/pca-code.json';

export type GeographicOption = {
  // 选项显示文本。
  label: string;
  // 条目的唯一键。
  key: string;
};

type DivisionNode = {
  // 业务编码。
  code: string;
  // 显示名称。
  name: string;
  // 树节点的直接下级。
  children?: DivisionNode[];
};

const directAdminCodes = new Set(['11', '12', '31', '50']);

const specialRegions: GeographicOption[] = [
  { label: '台湾省', key: '710000' },
  { label: '香港特别行政区', key: '810000' },
  { label: '澳门特别行政区', key: '820000' },
];

/**
 * 提取省级区划键。
 * 将区划编码换算为省级索引。
 */
const toProvinceKey = (code: string) => `${code}0000`;

/**
 * 提取市级区划键。
 * 将区划编码换算为城市索引。
 */
const toCityKey = (code: string) => (code.length === 4 ? `${code}00` : code);

/**
 * 生成区划选项。
 * 将行政区划名称与编码组织成选项。
 */
const toOption = (item: DivisionNode): GeographicOption => ({
  label: item.name,
  key: toCityKey(item.code),
});

export const provinceOptions: GeographicOption[] = [
  ...(pcaSource as DivisionNode[]).map((item) => ({
    label: item.name,
    key: toProvinceKey(item.code),
  })),
  ...specialRegions,
];

/**
 * 获取城市选项。
 * 按所在省份筛选可用的城市数据。
 */
export const getCityOptions = (provinceKey: string): GeographicOption[] => {
  const provinceCode =
    provinceKey.length === 2 ? provinceKey : provinceKey.slice(0, 2);
  const province = (pcaSource as DivisionNode[]).find(
    (item) => item.code === provinceCode,
  );

  // 按省份取得对应城市选项。
  if (province) {
    const children = province.children ?? [];
    const cityNodes = directAdminCodes.has(provinceCode)
      ? children.flatMap((item) => item.children ?? [item])
      : children;

    return cityNodes.map(toOption);
  }

  const specialRegion = specialRegions.find((item) => item.key === provinceKey);

  // 无法识别的特殊区划不生成候选项。
  if (!specialRegion) {
    return [];
  }

  return Object.keys(
    (hkMoTwSource as Record<string, Record<string, string[]>>)[
      specialRegion.label
    ] ?? {},
  ).map((name, index) => ({
    label: name,
    key: `${provinceCode}${String(index + 1).padStart(2, '0')}00`,
  }));
};
