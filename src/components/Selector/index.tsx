import { request } from '@umijs/max';
import { Select, type SelectProps } from 'antd';
import React, { useEffect, useState } from 'react';

export interface SelectorProps<T = Record<string, unknown>>
  extends Omit<SelectProps, 'options'> {
  /** 远程数据 URL；若提供则忽略 data */
  url?: string;
  /** 直接提供的列表数据 */
  data?: T[] | string;
  /** 用作 value 的字段名 */
  k: keyof T;
  /** 用作 label 的字段名 */
  v: keyof T;
  /** 是否显示 "全部" 选项 */
  showall?: boolean;
}

/**
 * 通用远程下拉选择器：优先使用 data prop，否则走 url 拉取。
 * 将传入数据转换成下拉组件接受的选项。
 */
function Selector<T extends Record<string, unknown>>({
  url,
  data,
  k,
  v,
  showall = true,
  ...rest
}: SelectorProps<T>) {
  const [options, setOptions] = useState<
    Array<{
      // 当前取值。
      value: string | number;
      // 列表项的显示文本。
      label: React.ReactNode;
    }>
  >([]);

  useEffect(() => {
    /**
     * 生成下拉选项。
     * 从每条记录提取显示标签和选中值。
     */
    const toOptions = (rows: T[]) =>
      rows.map((row) => ({
        value: row[k] as string | number,
        label: row[v] as React.ReactNode,
      }));

    // 先解析调用方提供的选项数据。
    if (data) {
      const parsed: T[] = typeof data === 'string' ? JSON.parse(data) : data;
      setOptions(toOptions(parsed));
      return;
    }

    // 需要远程数据时再访问选项接口。
    if (url) {
      request<{
        // 本地候选项集合。
        data?: T[];
      }>(url)
        .then((response) => {
          // 将有效响应转换为下拉选项。
          if (response?.data) setOptions(toOptions(response.data));
        })
        .catch(() => {
          /* swallow */
        });
    }
  }, [url, data, k, v]);

  const finalOptions = showall
    ? [{ value: '0000', label: '全部' }, ...options]
    : options;

  return <Select {...rest} options={finalOptions} />;
}

export default Selector;
