import { history, useModel } from '@umijs/max';
import { useEffect } from 'react';
import AuthBootstrapStatus from '@/components/AuthBootstrapStatus';
import {
  type MenuNavigationItem,
  resolveMenuNavigation,
} from '@/utils/menuNavigation';

/**
 * 确定系统首页。
 * 从可访问的菜单中选择登录后的落点。
 */
export default function RootPage() {
  const { initialState, loading } = useModel('@@initialState');
  const menus = (
    initialState?.currentUser as
      | (API.CurrentUser & {
          // 当前身份可访问的菜单。
          menus?: MenuNavigationItem[];
        })
      | undefined
  )?.menus;
  const targetPath = resolveMenuNavigation(menus || []).path;

  useEffect(() => {
    // 等待登录身份初始化完成。
    if (loading || !initialState?.currentUser) return;
    const hashPath =
      typeof window === 'undefined'
        ? ''
        : window.location.hash.replace(/^#/, '').split('?')[0];
    const currentPath = hashPath || history.location.pathname;

    // 只在根路径自动选择首页。
    if ('/' !== currentPath) return;
    history.replace(targetPath);
  }, [loading, targetPath, initialState?.currentUser]);

  return <AuthBootstrapStatus />;
}
