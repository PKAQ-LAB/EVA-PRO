import { Navigate, useModel } from '@umijs/max';
import React, { useMemo } from 'react';
/**
 * 登录态判定：服务端验证后 initialState 中已有 currentUser。
 *
 * V6 推荐做路由级权限判定时优先使用 access 插件 + access.ts 的 canX 规则
 * （routes 中 access: 'canAdmin'）。这里保留 useAuth + withAuth 主要是为了:
 *  - 兼容旧 EVA-PRO 业务代码
 *  - 在脱离路由 access 插件场景 (例如组件内条件渲染) 也能复用
 */
export const useAuth = (): { isLogin: boolean; isReady: boolean } => {
  const initialState = useModel('@@initialState');
  return useMemo(() => {
    const hasUser = !!initialState?.initialState?.currentUser;
    return {
      isLogin: hasUser,
      isReady: !initialState?.loading,
    };
  }, [initialState]);
};

export interface WithAuthOptions {
  /** 未登录时跳转的路径，默认 /user/login */
  redirectTo?: string;
}

/**
 * 高阶组件：包装一个路由组件，未登录时自动重定向到登录页。
 *
 * 用法:
 *   export default withAuth(MyPage);
 *   export default withAuth(MyPage, { redirectTo: '/user/login' });
 *
 * 等价于在 routes.ts 中给路由配置 access: 'canLogin' (推荐)。
 */
export function withAuth<P extends object>(
  Component: React.ComponentType<P>,
  options: WithAuthOptions = {},
): React.FC<P> {
  const { redirectTo = '/user/login' } = options;

  /**
   * 保护需要登录才能访问的页面。
   * 等待身份校验完成，未登录时记录返回地址再跳转。
   */
  const Wrapped: React.FC<P> = (props) => {
    const { isLogin, isReady } = useAuth();

    // 身份加载完成前不展示目标组件。
    if (!isReady) return null;

    // 未登录时保留原地址以便登录后返回。
    if (!isLogin) {
      const { pathname, search, hash } = window.location;
      const redirect = encodeURIComponent(`${pathname}${search}${hash}`);
      return <Navigate to={`${redirectTo}?redirect=${redirect}`} replace />;
    }
    return <Component {...props} />;
  };
  Wrapped.displayName = `withAuth(${Component.displayName || Component.name || 'Component'})`;
  return Wrapped;
}

export default withAuth;
