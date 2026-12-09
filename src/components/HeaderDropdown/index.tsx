import { Dropdown } from 'antd';
import type { DropDownProps } from 'antd/es/dropdown';
import { createStyles } from 'antd-style';
import { clsx } from 'clsx';
import React from 'react';

const useStyles = createStyles(({ token }) => {
  return {
    dropdown: {
      [`@media screen and (max-width: ${token.screenXS}px)`]: {
        width: '100%',
      },
      '.ant-dropdown-menu-item .anticon, .ant-dropdown-menu-submenu-title .anticon':
        {
          display: 'inline-flex',
          alignItems: 'center',
        },
      '.ant-dropdown-menu-submenu-title .anticon': {
        color: token.colorTextSecondary,
      },
    },
  };
});

export type HeaderDropdownProps = {
  // 下拉浮层样式类。
  overlayClassName?: string;
  // 浮层展开位置。
  placement?:
    | 'bottomLeft'
    | 'bottomRight'
    | 'topLeft'
    | 'topCenter'
    | 'topRight'
    | 'bottomCenter';
} & Omit<DropDownProps, 'overlay'>;

/**
 * 渲染顶栏下拉菜单。
 * 将触发元素和菜单配置传给下拉组件。
 */
const HeaderDropdown: React.FC<HeaderDropdownProps> = ({
  overlayClassName: cls,
  ...restProps
}) => {
  const { styles } = useStyles();
  return (
    <Dropdown
      classNames={{
        root: clsx(styles.dropdown, cls),
      }}
      {...restProps}
    />
  );
};

export default HeaderDropdown;
