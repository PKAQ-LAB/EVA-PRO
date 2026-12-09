import { Avatar, Tooltip } from 'antd';
import { clsx } from 'clsx';
import React from 'react';
import useStyles from './index.style';

export declare type SizeType = number | 'small' | 'default' | 'large';

export type AvatarItemProps = {
  // 补充提示内容。
  tips: React.ReactNode;
  // 资源地址。
  src: string;
  // 展示尺寸。
  size?: SizeType;
  // 附加样式。
  style?: React.CSSProperties;
  // 点击时触发的回调。
  onClick?: () => void;
};

export type AvatarListProps = {
  // 单项渲染组件。
  Item?: React.ReactElement<AvatarItemProps>;
  // 展示尺寸。
  size?: SizeType;
  // 最多显示的项目数。
  maxLength?: number;
  // 剩余人数的展示样式。
  excessItemsStyle?: React.CSSProperties;
  // 附加样式。
  style?: React.CSSProperties;
  // 组件承载的子内容。
  children:
    | React.ReactElement<AvatarItemProps>
    | React.ReactElement<AvatarItemProps>[];
};

/**
 * 换算头像尺寸样式。
 * 按尺寸选取头像组使用的样式类。
 */
const avatarSizeToClassName = (styles: any, size?: SizeType | 'mini') =>
  clsx(styles.avatarItem, {
    [styles.avatarItemLarge]: size === 'large',
    [styles.avatarItemSmall]: size === 'small',
    [styles.avatarItemMini]: size === 'mini',
  });

/**
 * 渲染单个头像。
 * 结合头像地址和提示内容展示成员。
 */
const Item: React.FC<AvatarItemProps> = ({ src, size, tips, onClick }) => {
  const { styles } = useStyles();
  const cls = avatarSizeToClassName(styles, size);
  const avatar = tips ? (
    <Tooltip title={tips}>
      <Avatar
        src={src}
        size={size}
        style={{
          cursor: onClick ? 'pointer' : undefined,
        }}
      />
    </Tooltip>
  ) : (
    <Avatar src={src} size={size} />
  );

  return (
    <li className={cls}>
      {onClick ? (
        <button type="button" className={styles.avatarButton} onClick={onClick}>
          {avatar}
        </button>
      ) : (
        avatar
      )}
    </li>
  );
};

/**
 * 展示成员头像组。
 * 按数量上限截取头像，其余成员集中显示。
 */
const AvatarList: React.FC<AvatarListProps> & {
  // 单项渲染组件。
  Item: typeof Item;
} = ({ children, size, maxLength = 5, excessItemsStyle, ...other }) => {
  const { styles } = useStyles();
  const numOfChildren = React.Children.count(children);
  const numToShow = maxLength >= numOfChildren ? numOfChildren : maxLength;
  const childrenArray = React.Children.toArray(
    children,
  ) as React.ReactElement<AvatarItemProps>[];
  const childrenWithProps = childrenArray.slice(0, numToShow).map((child) =>
    React.cloneElement(child, {
      size,
    }),
  );

  // 超出展示上限的头像合并到剩余人数中。
  if (numToShow < numOfChildren) {
    const cls = avatarSizeToClassName(styles, size);
    childrenWithProps.push(
      <li key="exceed" className={cls}>
        <Avatar
          size={size}
          style={excessItemsStyle}
        >{`+${numOfChildren - maxLength}`}</Avatar>
      </li>,
    );
  }
  return (
    <div {...other} className={styles.avatarList}>
      <ul> {childrenWithProps} </ul>
    </div>
  );
};

AvatarList.Item = Item;

export default AvatarList;
