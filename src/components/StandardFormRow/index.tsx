import { clsx } from 'clsx';
import React from 'react';
import useStyles from './index.style';

type StandardFormRowProps = {
  // 展示标题。
  title?: string;
  // 是否为最后一行。
  last?: boolean;
  // 是否独占一行。
  block?: boolean;
  // 栅格布局参数。
  grid?: boolean;
  // 组件承载的子内容。
  children?: React.ReactNode;
  // 附加样式。
  style?: React.CSSProperties;
};

/**
 * 排列表单行。
 * 按标签和内容区域组织表单布局。
 */
const StandardFormRow: React.FC<StandardFormRowProps> = ({
  title,
  children,
  last,
  block,
  grid,
  ...rest
}) => {
  const { styles } = useStyles();
  const cls = clsx(styles.standardFormRow, {
    [styles.standardFormRowBlock]: block,
    [styles.standardFormRowLast]: last,
    [styles.standardFormRowGrid]: grid,
  });
  return (
    <div className={cls} {...rest}>
      {title && (
        <div className={styles.label}>
          <span>{title}</span>
        </div>
      )}
      <div className={styles.content}>{children}</div>
    </div>
  );
};
export default StandardFormRow;
