import { LogoutOutlined, SkinOutlined } from '@ant-design/icons';
import { history, useModel } from '@umijs/max';
import type { MenuProps } from 'antd';
import { Spin } from 'antd';
import React, { startTransition } from 'react';
import { outLogin } from '@/services/auth';
import HeaderDropdown from '../HeaderDropdown';

type GlobalHeaderRightProps = {
  // 组件承载的子内容。
  children?: React.ReactNode;
};

const menuItems: MenuProps['items'] = [
  {
    key: 'theme',
    icon: <SkinOutlined />,
    label: '主题设置',
  },
  {
    type: 'divider' as const,
  },
  {
    key: 'logout',
    icon: <LogoutOutlined />,
    label: '退出登录',
  },
];

/**
 * 展示当前用户菜单。
 * 从登录用户信息生成头像入口和可用操作。
 */
export const AvatarDropdown: React.FC<GlobalHeaderRightProps> = ({
  children,
}) => {
  const { initialState, setInitialState } = useModel('@@initialState');

  /**
   * 执行用户菜单动作。
   * 按菜单键区分页面跳转与退出操作。
   */
  const onMenuClick: MenuProps['onClick'] = (event) => {
    const { key } = event;

    // 通过退出入口结束当前会话。
    if (key === 'logout') {
      startTransition(() => {
        setInitialState((s) => ({
          ...s,
          currentUser: undefined,
          dict: undefined,
          dictEtag: undefined,
          dictOwner: undefined,
          dictGeneration: undefined,
          dictStatus: undefined,
        }));
      });
      void outLogin().catch(() => {});
      const { pathname, search } = history.location;
      history.replace({
        pathname: '/user/login',
        search: new URLSearchParams({ redirect: pathname + search }).toString(),
      });
      return;
    }

    // 将主题选择同步到全局设置。
    if (key === 'theme') {
      setInitialState((s) => ({ ...s, settingDrawerOpen: true }));
      return;
    }
  };

  // 应用初始化期间暂不展示用户菜单。
  if (!initialState) {
    return <Spin size="small" />;
  }

  const { currentUser } = initialState;

  // 用户信息未就绪时保留加载占位。
  if (!currentUser) {
    return <Spin size="small" />;
  }

  return (
    <HeaderDropdown
      placement="bottomRight"
      menu={{
        selectedKeys: [],
        onClick: onMenuClick,
        items: menuItems,
      }}
      arrow
    >
      {children}
    </HeaderDropdown>
  );
};
