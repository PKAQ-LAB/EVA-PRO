import React from 'react';
import { isUrl } from './utils';

interface MenuLike {
  // 模块图标名称。
  icon?: string | React.ReactNode;
  // 树节点的直接下级。
  children?: MenuLike[];
  [k: string]: unknown;
}

interface TreeLike {
  // 记录标识。
  id: string | number;
  // 显示名称。
  name?: string;
  // 业务编码。
  code?: string;
  // 树节点的直接下级。
  children?: TreeLike[];
  [k: string]: unknown;
}

interface ModuleLike {
  // 模块对应的前端路径。
  path: string;
  // 树节点的直接下级。
  children?: ModuleLike[];
  [k: string]: unknown;
}

/**
 * 比较树节点标识。
 * 消除数值与字符串标识的类型差异。
 */
const isSameTreeId = (left: TreeLike['id'], right: TreeLike['id']) =>
  String(left) === String(right);

/**
 * 将后端返回的菜单 JSON 中字符串图标名替换为对应的 React 图标节点。
 * iconMap 可以由 src/appicon 提供（TASK-13 中迁入）。
 */
export function loopMenuItem<T extends MenuLike>(
  menus: T[] | undefined,
  iconMap: Record<string, React.ReactNode> = {},
): T[] {
  // 缺少菜单集合时返回空树。
  if (!menus) return [];
  return menus.map(({ icon, children, ...item }) => {
    const next: T = { ...(item as T) };

    // 将预设图标名替换为对应的菜单图标。
    if (typeof icon === 'string' && iconMap[icon]) {
      (next as MenuLike).icon = iconMap[icon];
    }
    // 未命中预设时保留已提供的图标。
    else if (icon) {
      (next as MenuLike).icon = icon;
    }

    // 对子菜单应用相同的图标转换。
    if (children) {
      (next as MenuLike).children = loopMenuItem(children as T[], iconMap);
    }
    return next;
  });
}

/**
 * 查找有下级的目标节点。
 * 沿树结构收集匹配项以提示删除限制。
 */
const filterID = (
  data: TreeLike[],
  id: TreeLike['id'],
  itemArray: string[],
): void => {
  data.forEach((item) => {
    // 定位待检查的选中节点。
    if (isSameTreeId(item.id, id)) {
      // 收集仍有子节点的名称供用户处理。
      if (item.children && item.name) itemArray.push(item.name);
    }
    // 继续到下一级查找目标标识。
    else if (item.children) {
      filterID(item.children, id, itemArray);
    }
  });
};

/**
 * 汇总存在下级的选中项。
 * 逐项检查选中标识并拼接提示内容。
 */
export function hasChildren(
  data: TreeLike[],
  idArray: Array<TreeLike['id']>,
): string {
  const itemArray: string[] = [];

  // 逐个检查选中项是否仍有下级。
  for (const id of idArray) {
    filterID(data, id, itemArray);
  }
  return itemArray.join(',');
}

/**
 * 取第一个叶子节点的 path。
 * 沿第一项的子树递归定位具体页面。
 */
export function getFirstLeaf(data: ModuleLike[]): string {
  const head = data[0];

  // 空树没有可跳转的叶子路径。
  if (!head) return '';
  return head.children ? getFirstLeaf(head.children) : head.path;
}

/**
 * 获取兄弟节点。
 * 按上级标识返回对应子树，根层直接返回顶级集合。
 */
export function getNodeBorther(
  data: TreeLike[],
  targetPid: TreeLike['id'] | '' | '-',
): TreeLike[] {
  // 根级节点直接使用顶层集合。
  if (
    targetPid === '0' ||
    targetPid === 0 ||
    targetPid === '-' ||
    targetPid === '' ||
    !targetPid
  ) {
    return [...data];
  }
  let dude: TreeLike[] = [];

  // 仅在当前层有数据时继续搜索。
  if (data && data.length > 0) {
    data.forEach((item) => {
      // 命中上级后复制其子节点作为同级集合。
      if (isSameTreeId(item.id, targetPid) && item.children) {
        dude = [...item.children];
      }
      // 在其他分支中递归查找上级。
      else if (item.children) {
        const found = getNodeBorther(item.children, targetPid);

        // 只有命中的分支才覆盖当前结果。
        if (found.length) dude = found;
      }
    });
  }
  return dude;
}

/**
 * 拼接绝对 path（递归处理子节点）。
 * 递归补齐相对路径并保留外部地址。
 */
export function moudleFormatter<T extends ModuleLike>(
  data: T[],
  parentPath = '/',
): T[] {
  return data.map((item) => {
    let { path } = item;

    // 外部链接不拼接父级路由。
    if (!isUrl(path)) {
      path = parentPath + item.path;
    }
    const result: T = { ...(item as T), path };

    // 向下传递当前模块的路径前缀。
    if (item.children) {
      (result as ModuleLike).children = moudleFormatter(
        item.children,
        `${parentPath}${item.path}/`,
      );
    }
    return result;
  });
}

/**
 * 字典数据按文本过滤（递归）。
 * 在副本中保留命中项及其上级节点。
 */
export function dictFilter(
  data: TreeLike[] | undefined,
  searchText: string,
): TreeLike[] {
  // 没有字典数据时返回空结果。
  if (!data) return [];
  // V6 推荐 structuredClone 替代 lodash.cloneDeep
  const tempData: TreeLike[] = structuredClone(data);

  return tempData.filter((node) => {
    // 提供搜索词后再筛选名称和编码。
    if (searchText && searchText.length > 0) {
      // 先过滤下级，保留命中项的上级路径。
      if (node.children) {
        node.children = dictFilter(node.children, searchText);
      }
      const matchName = node.name ? node.name.search(searchText) !== -1 : false;
      const matchCode = node.code ? node.code.search(searchText) !== -1 : false;
      return (
        matchName || matchCode || (node.children && node.children.length > 0)
      );
    }
    return true;
  });
}
