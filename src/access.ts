/**
 * @see https://umijs.org/docs/max/access#access
 * */

import { canReadLoginLog } from '@/pages/log/login/permissions';
import {
  canActionResource,
  type ResourcePermissionUser,
} from '@/utils/resourcePermission';

/**
 * 组装页面访问能力。
 * 从当前用户提取管理员、登录日志和菜单动作的判断入口。
 */
export default function access(
  initialState:
    | {
        // 当前登录用户。
        currentUser?: ResourcePermissionUser;
      }
    | undefined,
) {
  const { currentUser } = initialState ?? {};
  const roles = currentUser?.authorities;
  return {
    // 仅控制当前范围内的管理界面，跨租户访问仍由服务端单独校验。
    canAdmin:
      Array.isArray(roles) &&
      (roles.includes('ROLE_ADMIN') || roles.includes('ROLE_TENANT_ADMIN')),
    canReadLoginLogs: canReadLoginLog(currentUser, 'list'),
    canAction: (menuIdentifier: string, key: string) =>
      canActionResource(currentUser, menuIdentifier, key),
  };
}
