import { Tooltip } from 'antd';
import type { CSSProperties, ReactNode } from 'react';

/**
 * 呈现文本单元格。
 * 对缺失值使用占位符，为长文本提供完整内容。
 */
export function TextCell({
  text,
  children,
  maxWidth = '100%',
}: {
  // 单元格显示文本。
  text: unknown;
  // 组件承载的子内容。
  children?: ReactNode;
  // 内容最大宽度。
  maxWidth?: CSSProperties['maxWidth'];
}) {
  const value =
    typeof text === 'string' || typeof text === 'number' ? String(text) : '';

  // 空白文本统一显示占位符。
  if (!value) return <span>—</span>;
  return (
    <Tooltip
      title={value}
      classNames={{ root: 'eva-table-text-tooltip' }}
      styles={{
        root: { maxWidth: 'min(640px, calc(100vw - 32px))' },
        container: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      }}
    >
      <span
        style={{
          display: 'inline-block',
          verticalAlign: 'middle',
          maxWidth,
          minWidth: 0,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {children ?? value}
      </span>
    </Tooltip>
  );
}

/**
 * 配置文本列。
 * 把文本展示和溢出提示统一到列表列定义。
 */
export function textColumn<T>(
  title: ReactNode,
  key: Extract<keyof T, string>,
  width: number,
) {
  return {
    title,
    dataIndex: key,
    width,
    align: 'left' as const,
    ellipsis: { showTitle: false },
    render: (_: unknown, record: T) => <TextCell text={record[key]} />,
  };
}

const actionStyle: CSSProperties = {
  textAlign: 'center',
  whiteSpace: 'nowrap',
  overflow: 'visible',
  textOverflow: 'clip',
};

/**
 * 配置操作列。
 * 让操作居中且不因列宽被截断。
 */
export function actionColumn(width: number) {
  return {
    align: 'center' as const,
    width,
    minWidth: width,
    ellipsis: false,
    onCell: () => ({ style: actionStyle }),
    onHeaderCell: () => ({ style: actionStyle }),
  };
}

/**
 * 排列行操作。
 * 将同一行的操作入口保持在一组。
 */
export function ActionGroup({
  children,
}: {
  // 组件承载的子内容。
  children: ReactNode;
}) {
  return (
    <span
      data-no-row-view
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'nowrap',
        whiteSpace: 'nowrap',
        overflow: 'visible',
        gap: 4,
      }}
    >
      {children}
    </span>
  );
}
