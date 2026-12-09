import clsx from 'clsx';
// @ts-expect-error: masonry-layout has no bundled types
import Masonry from 'masonry-layout';
import React, { useEffect, useRef } from 'react';
import isEqual from 'react-fast-compare';
import styles from './index.module.css';

export interface WaterFallProps<T = unknown> {
  // 样式类前缀。
  prefixCls?: string;
  // 附加样式类。
  className?: string;
  // 附加样式。
  style?: React.CSSProperties;
  // 单项展示样式。
  itemStyle?: React.CSSProperties;
  // 列表数据源。
  dataSource?: T[];
  // 瀑布流列宽。
  columnWidth?: string | number;
  // 相邻列间距。
  gutter?: number;
  // 是否按水平方向排序。
  horizontalOrder?: boolean;
  // 是否使用百分比定位。
  percentPosition?: boolean;
  // 是否适配容器宽度。
  fitWidth?: boolean;
  // 自定义渲染入口。
  render?: (item: T, index: number) => React.ReactNode;
  // 布局完成通知。
  onLayout?: (items: unknown, instance: unknown) => void;
  // 读取当前布局实例的方法。
  getInstance?: (instance: unknown) => void;
}

/**
 * 瀑布流组件，基于 masonry-layout，并通过 ResizeObserver 自适应宽度。
 * 在容器和子项就绪后驱动布局实例。
 */
function WaterFall<T>({
  prefixCls = 'antui-waterfall',
  className,
  style,
  itemStyle,
  dataSource = [],
  columnWidth,
  gutter,
  horizontalOrder,
  percentPosition,
  fitWidth,
  render,
  onLayout,
  getInstance,
}: WaterFallProps<T>) {
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const msnryRef = useRef<{
    // 重新计算排版的方法。
    layout: () => void;
    // 销毁布局实例的方法。
    destroy: () => void;
    // 注册事件监听。
    on: (event: string, handler: (...args: unknown[]) => void) => void;
    // 取消事件监听。
    off: (event: string, handler: (...args: unknown[]) => void) => void;
  } | null>(null);
  const lastSizeRef = useRef<{
    // 展示宽度。
    width: number;
    // 展示高度。
    height: number;
  } | null>(null);

  useEffect(() => {
    // 容器就绪后才能初始化排版实例。
    if (!nodeRef.current) return;
    const msnry = new Masonry(nodeRef.current, {
      itemSelector: `.${prefixCls}-item`,
      columnWidth:
        typeof columnWidth === 'string' ? `.${prefixCls}-item` : columnWidth,
      gutter,
      horizontalOrder,
      percentPosition,
      fitWidth,
    });
    msnryRef.current = msnry as never;

    /**
     * 通知布局完成。
     * 把本轮排版结果传给外部监听方。
     */
    const handleLayoutComplete = (...args: unknown[]) => {
      onLayout?.(args[0], msnry);
    };
    msnry.on('layoutComplete', handleLayoutComplete);
    getInstance?.(msnry);

    const observer = new ResizeObserver((entries) => {
      const next = entries[0].contentRect;
      const size = { width: next.width, height: next.height };

      // 仅在尺寸变化后重新排版。
      if (!isEqual(size, lastSizeRef.current)) {
        lastSizeRef.current = size;
        msnryRef.current?.layout();
      }
    });
    observer.observe(nodeRef.current);

    return () => {
      observer.disconnect();
      msnry.off('layoutComplete', handleLayoutComplete);
      msnry.destroy();
      msnryRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const itemStyles: React.CSSProperties = {
    width: columnWidth,
    ...(gutter ? { marginBottom: gutter } : null),
  };

  return (
    <div
      ref={nodeRef}
      className={clsx(prefixCls, styles.waterfall, className)}
      style={style}
    >
      {dataSource.map((item, index) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: data has no stable id
          key={index}
          className={clsx(`${prefixCls}-item`, styles.waterfallItem)}
          style={{ ...itemStyles, ...itemStyle }}
        >
          {(render ?? ((it: T) => it as unknown as React.ReactNode))(
            item,
            index,
          )}
        </div>
      ))}
    </div>
  );
}

export default WaterFall;
