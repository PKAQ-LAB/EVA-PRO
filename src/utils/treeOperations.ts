export interface TreeOperationNode {
  // 记录标识。
  id?: string | number;
  // 显示名称。
  name?: string;
  // 树节点的直接下级。
  children?: TreeOperationNode[];
}

export type TreeMoveDirection = 'up' | 'down';

export interface TreeSiblingMove<T> {
  // 需要调整位置的节点。
  current: T;
  // 与当前节点交换位置的同级节点。
  target: T;
  // 当前节点在同级中的位置。
  currentIndex: number;
  // 移动目标在同级中的位置。
  targetIndex: number;
}

/**
 * 统一树节点标识。
 * 把有效标识转换为字符串，避免数值和文本比较失配。
 */
const normalizeTreeId = (id: unknown): string | undefined => {
  // 缺失标识不能参与树节点匹配。
  if (id === undefined || id === null || id === '') {
    return undefined;
  }
  return String(id);
};

/**
 * 检查实际下级节点。
 * 仅将存在有效子节点的记录视为父节点。
 */
export const hasActualChildren = (node: TreeOperationNode): boolean =>
  Array.isArray(node.children) && node.children.length > 0;

/**
 * 复制树结构。
 * 逐层生成独立节点以保护原始数据。
 */
const cloneTree = <T extends TreeOperationNode>(
  nodes: T[],
  options: {
    // 需要排除的子树根标识。
    excludedId?: string;
    // 判断节点是否命中筛选条件的方法。
    predicate?: (node: T) => boolean;
  } = {},
): T[] => {
  const seenIds = new Set<string>();
  const ancestors = new Set<object>();

  /**
   * 复制当前分支。
   * 跳过重复和排除项，仅保留命中节点及其上级路径。
   */
  const visit = (items: T[]): T[] =>
    items.flatMap((node) => {
      // 复制前截断无效节点和循环引用。
      if (!node || typeof node !== 'object' || ancestors.has(node)) {
        return [];
      }

      const id = normalizeTreeId(node.id);

      // 排除指定子树和已处理标识。
      if (id && (id === options.excludedId || seenIds.has(id))) {
        return [];
      }

      // 登记已复制的节点，防止重复展示。
      if (id) {
        seenIds.add(id);
      }

      ancestors.add(node);
      const children = visit(
        (Array.isArray(node.children) ? node.children : []) as T[],
      );
      ancestors.delete(node);

      // 未命中筛选条件时仍需考虑下级结果。
      if (
        options.predicate &&
        !options.predicate(node) &&
        children.length === 0
      ) {
        return [];
      }

      const { children: _children, ...rest } = node;
      return [
        {
          ...rest,
          ...(children.length > 0 ? { children } : {}),
        } as T,
      ];
    });

  return visit(nodes);
};

/**
 * 过滤树时保留命中节点的祖先，并始终返回新对象。
 * 保留符合条件的节点及到达它们所需的上级路径。
 */
export const filterTree = <T extends TreeOperationNode>(
  nodes: T[],
  predicate: (node: T) => boolean,
): T[] => cloneTree(nodes, { predicate });

/**
 * 从父节点候选树中移除当前节点及其全部后代。
 * 选择上级时移除当前节点及其所有后代。
 */
export const excludeTreeSubtree = <T extends TreeOperationNode>(
  nodes: T[],
  excludedId?: string | number,
): T[] =>
  cloneTree(nodes, {
    excludedId: normalizeTreeId(excludedId),
  });

/**
 * 定位树节点。
 * 按标识递归查找对应的业务记录。
 */
export const findTreeNode = <T extends TreeOperationNode>(
  nodes: T[],
  nodeId?: string | number,
): T | undefined => {
  const targetId = normalizeTreeId(nodeId);

  // 缺少目标标识时停止查找。
  if (!targetId) {
    return undefined;
  }

  const seenIds = new Set<string>();
  const ancestors = new Set<object>();

  /**
   * 沿层级查找目标。
   * 记录已经访问的节点，命中标识后提前返回。
   */
  const visit = (items: T[]): T | undefined => {
    // 逐层搜索候选节点。
    for (const node of items) {
      // 跳过非法节点和指向上级的循环。
      if (!node || typeof node !== 'object' || ancestors.has(node)) {
        continue;
      }

      const id = normalizeTreeId(node.id);

      // 同一标识只参与一次搜索。
      if (id && seenIds.has(id)) {
        continue;
      }

      // 登记已搜索的节点标识。
      if (id) {
        seenIds.add(id);
      }

      // 当前节点命中时直接返回。
      if (id === targetId) {
        return node;
      }

      ancestors.add(node);
      const result = visit(
        (Array.isArray(node.children) ? node.children : []) as T[],
      );
      ancestors.delete(node);

      // 子树已命中时不再检查其他分支。
      if (result) {
        return result;
      }
    }
    return undefined;
  };

  return visit(nodes);
};

/**
 * 校验新的父节点不是当前节点本身或其任意后代。
 * 防止将节点移入自身或下级造成循环。
 */
export const isTreeParentAllowed = <T extends TreeOperationNode>(
  nodes: T[],
  nodeId?: string | number,
  parentId?: string | number,
): boolean => {
  const currentId = normalizeTreeId(nodeId);
  const nextParentId = normalizeTreeId(parentId);

  // 新增节点或选择根级时不会指向自身下级。
  if (!currentId || !nextParentId || nextParentId === '0') {
    return true;
  }

  // 禁止将自身作为父节点。
  if (currentId === nextParentId) {
    return false;
  }

  const currentNode = findTreeNode(nodes, currentId);

  // 树中没有原节点时跳过后代检查。
  if (!currentNode) {
    return true;
  }
  return !findTreeNode(
    (Array.isArray(currentNode.children) ? currentNode.children : []) as T[],
    nextParentId,
  );
};

/**
 * 收集删除阻碍。
 * 检查待删节点是否仍有受保护的下级。
 */
export const getDeleteBlockers = <T extends TreeOperationNode>(
  nodes: T[],
  selectedIds: Array<string | number>,
): T[] => {
  const selected = new Set(selectedIds.map(String));
  const blockers: T[] = [];
  const seenIds = new Set<string>();
  const ancestors = new Set<object>();

  /**
   * 检查选中项下级。
   * 只收集仍有子节点的待删记录，避免重复报告。
   */
  const visit = (items: T[]) => {
    items.forEach((node) => {
      // 忽略无效节点并截断层级循环。
      if (!node || typeof node !== 'object' || ancestors.has(node)) {
        return;
      }

      const id = normalizeTreeId(node.id);

      // 已检查过的节点不重复报告。
      if (id && seenIds.has(id)) {
        return;
      }

      // 记录本次已经检查的节点标识。
      if (id) {
        seenIds.add(id);
      }

      // 选中节点仍有下级时加入删除阻碍列表。
      if (id && selected.has(id) && hasActualChildren(node)) {
        blockers.push(node);
      }

      ancestors.add(node);
      visit((Array.isArray(node.children) ? node.children : []) as T[]);
      ancestors.delete(node);
    });
  };

  visit(nodes);
  return blockers;
};

/**
 * 按节点真实 ID 定位同级移动目标，避免使用过滤列表或表格渲染索引。
 * 在同一父级下确定目标位置及相邻节点。
 */
export const getSiblingMove = <T extends TreeOperationNode>(
  nodes: T[],
  nodeId: string | number,
  direction: TreeMoveDirection,
): TreeSiblingMove<T> | undefined => {
  const targetId = normalizeTreeId(nodeId);

  // 未指定待移动节点时不计算顺序。
  if (!targetId) {
    return undefined;
  }

  const seenIds = new Set<string>();
  const ancestors = new Set<object>();

  /**
   * 定位同层移动目标。
   * 在当前兄弟集合中计算相邻位置，禁止跨层移动。
   */
  const visit = (siblings: T[]): TreeSiblingMove<T> | undefined => {
    // 按同一父级下的顺序定位移动目标。
    for (let index = 0; index < siblings.length; index += 1) {
      const node = siblings[index];

      // 忽略无效节点与祖先引用。
      if (!node || typeof node !== 'object' || ancestors.has(node)) {
        continue;
      }

      const id = normalizeTreeId(node.id);

      // 已处理的标识不再参与位置计算。
      if (id && seenIds.has(id)) {
        continue;
      }

      // 登记当前节点以防重复移动。
      if (id) {
        seenIds.add(id);
      }

      // 在命中节点的同级范围内计算相邻位置。
      if (id === targetId) {
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        const target = siblings[targetIndex];

        // 已到同级边界时不可继续移动。
        if (!target) {
          return undefined;
        }
        return {
          current: node,
          target,
          currentIndex: index,
          targetIndex,
        };
      }

      ancestors.add(node);
      const result = visit(
        (Array.isArray(node.children) ? node.children : []) as T[],
      );
      ancestors.delete(node);

      // 找到目标位置后结束递归。
      if (result) {
        return result;
      }
    }
    return undefined;
  };

  return visit(nodes);
};
