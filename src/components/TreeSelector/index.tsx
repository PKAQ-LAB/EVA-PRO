import { request } from '@umijs/max';
import { TreeSelect, type TreeSelectProps } from 'antd';
import React, { useEffect, useState } from 'react';

interface TreeNode {
  // 展示标题。
  title: React.ReactNode;
  // 当前取值。
  value: string | number;
  // 树节点的直接下级。
  children?: TreeNode[];
}

/**
 * 去除重复树节点。
 * 按节点标识去重，避免重复展示同一节点。
 */
const deduplicateTreeNodes = (
  nodes: TreeNode[],
  seenValues = new Set<string>(),
): TreeNode[] =>
  nodes.flatMap((node) => {
    const value = String(node.value);

    // 忽略已出现的节点值，避免重复选项。
    if (seenValues.has(value)) return [];
    seenValues.add(value);

    const next = { ...node };

    // 对子树沿用同一去重集合。
    if (node.children) {
      next.children = deduplicateTreeNodes(node.children, seenValues);
    }
    return [next];
  });

export interface TreeSelectorProps
  extends Omit<TreeSelectProps, 'treeData' | 'treeNodeFilterProp'> {
  /** 远程数据 URL；若提供则忽略 data prop 中的初始值 */
  url?: string;
  /** 静态数据 */
  data?: TreeNode[];
  /** [valueKey, titleKey, childrenKey] 字段映射 */
  keys?: [string, string, string];
  /** 在结果前插入 "全部" 节点 */
  showAll?: boolean;
  /** 启用搜索 */
  search?: boolean;
}

/**
 * 遍历候选树。
 * 逐层转换节点及其下级选项。
 */
const travelTreeData = (
  nodes: Array<Record<string, unknown>>,
  valueKey: string,
  titleKey: string,
  childrenKey: string,
  ancestorObjects = new WeakSet<object>(),
): TreeNode[] =>
  nodes.flatMap((item) => {
    // 截断指回上级的循环引用。
    if (ancestorObjects.has(item)) return [];
    ancestorObjects.add(item);

    const node: TreeNode = {
      title: item[titleKey] as React.ReactNode,
      value: item[valueKey] as string | number,
    };
    const children = item[childrenKey];

    // 有实际子节点时才生成下级选项。
    if (Array.isArray(children) && children.length > 0) {
      node.children = travelTreeData(
        children as Array<Record<string, unknown>>,
        valueKey,
        titleKey,
        childrenKey,
        ancestorObjects,
      );
    }
    ancestorObjects.delete(item);
    return node;
  });

/**
 * 远程获取树形结构下拉菜单。
 * 用处理后的节点集合承载树形选择。
 */
const TreeSelector: React.FC<TreeSelectorProps> = ({
  url,
  data,
  keys,
  showAll = true,
  search = false,
  ...rest
}) => {
  const [treeData, setTreeData] = useState<TreeNode[]>(() => [...(data ?? [])]);

  useEffect(() => {
    // 按提供的地址加载树节点。
    if (url) {
      request<{
        // 请求是否成功。
        success?: boolean;
        // 本地候选项集合。
        data?: TreeNode[];
      }>(url)
        .then((response) => {
          // 请求成功后组装树形候选项。
          if (response?.success) {
            const nodes = [
              ...(showAll ? [{ title: '全部', value: '0' }] : []),
              ...(response.data ?? []),
            ];
            setTreeData(nodes);
          }
        })
        .catch(() => {
          /* swallow */
        });
    }
    // 直接使用调用方传入的树数据。
    else if (data) {
      setTreeData([...data]);
    }
  }, [url, data, showAll]);

  const mappedData = keys
    ? travelTreeData(
        treeData as unknown as Array<Record<string, unknown>>,
        keys[0],
        keys[1],
        keys[2],
      )
    : treeData;
  const finalData = deduplicateTreeNodes(mappedData);

  // 无候选项时不显示空选择框。
  if (!finalData.length) return null;

  const searchProps: Pick<TreeSelectProps, 'showSearch' | 'filterTreeNode'> =
    search
      ? {
          showSearch: true,
          filterTreeNode: (val, node) =>
            new RegExp(val, 'i').test(
              `${
                (
                  node as {
                    // 当前取值。
                    value?: unknown;
                  }
                ).value ?? ''
              }${
                (
                  node as {
                    // 展示标题。
                    title?: unknown;
                  }
                ).title ?? ''
              }`,
            ),
        }
      : {};

  return <TreeSelect {...rest} {...searchProps} treeData={finalData} />;
};

export default TreeSelector;
