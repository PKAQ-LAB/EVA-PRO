import { needsSessionCheck, recheckSharedSession, SharedSessionLost } from '@/utils/sessionRecovery';
import { request } from '@umijs/max';
import {
  assertSession,
  isAuthExpiredError,
  logoutPending,
  pendingLogoutKey,
  sessionChanged,
  sessionVersion,
  withSessionLock,
} from '@/utils/authState';
import { recordRotation } from '@/utils/tokenRefresh';

export interface AuthLoginParams {
  account?: string;
  password?: string;
  autoLogin?: boolean;
}

export interface AuthLoginResult {
  resourcePermissionEnabled?: boolean;
  dataPermissionEnabled?: boolean;
  success?: boolean;
  code?: string;
  message?: string;
  data?: {
    user_info?: Record<string, unknown>;
    rotateAt?: number;
    generation?: number;
  };
}

export function authSuccess(result: AuthLoginResult) {
  return (
    result.success === true ||
    (result.success === undefined &&
      ['0000', '0001', '0003', '0005'].includes(result.code ?? ''))
  );
}

export async function fetchSession() {
  const version = sessionVersion();
  const result = await request<AuthLoginResult>('/api/auth/session', {
    method: 'GET',
    skipErrorHandler: true,
  }).catch(error => {
    if (!needsSessionCheck(error)) throw error;
    return recheckSharedSession(version);
  });
  if (
    !authSuccess(result) ||
    !result.data?.user_info ||
    Array.isArray(result.data.user_info) ||
    typeof result.data.user_info !== 'object' ||
    !Object.keys(result.data.user_info).length
  ) {
    throw new Error('登录状态初始化响应无效');
  }
  recordRotation(result.data.rotateAt, result.data.generation);
  return result;
}

export function login(
  body: AuthLoginParams,
  options?: Record<string, unknown>,
) {
  return withSessionLock(async () => {
    await revokePendingLogout();
    const result = await request<AuthLoginResult>('/api/auth/login', {
      ...options,
      method: 'POST',
      data: body,
    });
    if (authSuccess(result)) {
      localStorage.removeItem(pendingLogoutKey);
      sessionChanged();
      recordRotation(result.data?.rotateAt, result.data?.generation);
    }
    return result;
  });
}

async function revokePendingLogout() {
  if (!logoutPending()) return;
  const version = sessionVersion();
  for (let attempt = 0; attempt < 2; attempt++) {
    assertSession(version);
    try {
      const result = await request<AuthLoginResult>('/api/auth/logout', {
        method: 'POST',
        timeout: 10000,
        skipErrorHandler: true,
      });
      if (!authSuccess(result)) throw new Error('尚未确认退出上一会话，请重试');
      break;
    } catch (error) {
      if (!needsSessionCheck(error)) {
        if (isAuthExpiredError(error)) break;
        throw error;
      }
      if (attempt) throw error;
      try {
        await recheckSharedSession(version);
      } catch (probeError) {
        if (probeError instanceof SharedSessionLost) break;
        throw probeError;
      }
      // 已确认浏览器持有有效的共享 Cookie，仅再撤销一次。
    }
  }
  assertSession(version);
  localStorage.removeItem(pendingLogoutKey);
}

export function finishPendingLogout() {
  return withSessionLock(revokePendingLogout);
}

export function outLogin() {
  localStorage.setItem(pendingLogoutKey, '1');
  sessionChanged();
  return finishPendingLogout().catch(() => {});
}
