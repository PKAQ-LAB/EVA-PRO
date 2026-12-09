import type { CSSProperties } from 'react';
import React from 'react';
import styles from './index.module.css';

/**
 * 显示九宫格加载动画。
 * 按顺序排列方块，让各格错峰缩放。
 */
export default function CubeLoading({
  className,
  style,
}: {
  // 附加样式类。
  className?: string;
  // 附加样式。
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={[styles.indicator, className].filter(Boolean).join(' ')}
      style={style}
    >
      <span className={styles.grid}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((cube) => (
          <span key={cube} className={styles.cube} />
        ))}
      </span>
    </span>
  );
}
