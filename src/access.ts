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
  return {
    canAdmin: currentUser && currentUser.access === 'admin',
    canReadLoginLogs: canReadLoginLog(currentUser, 'list'),
    canAction: (menuIdentifier: string, key: string) =>
      canActionResource(currentUser, menuIdentifier, key),
  };
}
