import { needsSessionCheck, recheckSharedSession, SharedSessionLost } from '@/utils/sessionRecovery';
import { request } from '@umijs/max';
import {
  assertSession,
  getErrorCode,
  isAuthExpiredError,
  logoutPending,
  pendingLogoutKey,
  sessionChanged,
  sessionOccupied,
  sessionVersion,
  sessionWriterKey,
  withSessionLock,
} from '@/utils/authState';
import { recordRotation, rotationSchedule } from '@/utils/tokenRefresh';

export interface AuthLoginParams {
  // 登录账号。
  account?: string;
  // 登录表单提交的密码。
  password?: string;
  // 用户选择的自动登录偏好。
  autoLogin?: boolean;
}

export interface AuthLoginResult {
  // 是否按菜单资源控制按钮可见性。
  resourcePermissionEnabled?: boolean;
  // 是否启用数据范围配置。
  dataPermissionEnabled?: boolean;
  // 本次操作是否成功。
  success?: boolean;
  // 服务端业务状态码。
  code?: string;
  // 服务端返回的结果说明。
  message?: string;
  data?: {
    // 当前浏览器凭据对应的用户资料。
    user_info?: Record<string, unknown>;
    // 服务端建议下次轮换的时间。
    rotateAt?: number;
    // 用于识别迟到响应的会话代次。
    generation?: number;
  };
}

/**
 * 确认登录操作结果。
 * 优先采用明确的成功标志，兼容仅返回成功业务码的接口。
 */
export function authSuccess(result: AuthLoginResult) {
  return (
    result.success === true ||
    (result.success === undefined &&
      ['0000', '0001', '0003', '0005'].includes(result.code ?? ''))
  );
}

/**
 * 检查首次访问是否可能遇到共享凭据变更。
 * 本地记录只决定是否复核拒绝响应，登录身份始终来自服务端。
 */
function hasSessionActivity() {
  return Boolean(
    sessionVersion() ||
      rotationSchedule() ||
      logoutPending() ||
      sessionOccupied(sessionWriterKey),
  );
}

/**
 * 恢复浏览器当前身份。
 * 普通调用必须得到完整用户资料，拒绝时保留原有的共享凭据复核流程。
 */
export function fetchSession(): Promise<AuthLoginResult>;
/**
 * 查询首屏身份。
 * 没有会话活动且服务端明确拒绝时返回空值，供登录页面直接展示表单。
 */
export function fetchSession(mode: 'startup'): Promise<AuthLoginResult | undefined>;
/**
 * 按本次登录周期校验服务端会话。
 * 请求前后均未发现登录或轮换迹象时，首次访问无需再发送相同的匿名查询。
 */
export async function fetchSession(mode?: 'startup') {
  const version = sessionVersion();
  const firstVisit = mode === 'startup' && !hasSessionActivity();
  let result: AuthLoginResult;
  try {
    result = await request<AuthLoginResult>('/api/auth/session', {
      method: 'GET',
      skipErrorHandler: true,
    });
  } catch (error) {
    assertSession(version);
    // 普通失败不进入凭据竞争复核。
    if (!needsSessionCheck(error)) throw error;
    // 只有服务端明确报告登录失效且期间没有发生凭据变更时才直接展示登录页。
    if (
      firstVisit &&
      getErrorCode(error) === '0x000-00005' &&
      !hasSessionActivity()
    ) return undefined;
    result = await recheckSharedSession(version);
  }
  assertSession(version);

  // 拒绝缺少有效用户资料的成功响应。
  if (
    !result ||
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

/**
 * 建立新的浏览器登录状态。
 * 先确认上次退出已处理，认证成功后再切换本地身份。
 */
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

    // 只有认证成功才能切换页面身份。
    if (authSuccess(result)) {
      localStorage.removeItem(pendingLogoutKey);
      sessionChanged();
      recordRotation(result.data?.rotateAt, result.data?.generation);
    }
    return result;
  });
}

/**
 * 完成之前未确认的退出请求。
 * 遇到凭据冲突时读取当前身份，仍有效才补发一次退出。
 */
async function revokePendingLogout() {
  // 没有退出待办时不占用服务端资源。
  if (!logoutPending()) return;
  const version = sessionVersion();

  // 首次撤销遇到竞争时最多补发一次。
  for (let attempt = 0; attempt < 2; attempt++) {
    assertSession(version);
    try {
      const result = await request<AuthLoginResult>('/api/auth/logout', {
        method: 'POST',
        timeout: 10000,
        skipErrorHandler: true,
      });

      // 未确认退出成功时保留待办。
      if (!authSuccess(result)) throw new Error('尚未确认退出上一会话，请重试');
      break;
    } catch (error) {
      // 区分凭据竞争与其他退出错误。
      if (!needsSessionCheck(error)) {
        // 明确失效的旧身份不再阻塞新登录。
        if (isAuthExpiredError(error)) break;
        throw error;
      }

      // 第二次仍被拒绝时等待人工重试。
      if (attempt) throw error;
      try {
        await recheckSharedSession(version);
      } catch (probeError) {
        // 无法恢复旧身份时解除本地退出阻塞。
        if (probeError instanceof SharedSessionLost) break;
        throw probeError;
      }
      // 已确认浏览器持有有效的共享 Cookie，仅再撤销一次。
    }
  }
  assertSession(version);
  localStorage.removeItem(pendingLogoutKey);
}

/**
 * 串行处理待退出状态。
 * 与其他标签页的凭据变更互斥，防止误撤销新登录。
 */
export function finishPendingLogout() {
  return withSessionLock(revokePendingLogout);
}

/**
 * 发起用户主动退出。
 * 立即隔离旧身份，服务不可用时保留待办以便联网后重试。
 */
export function outLogin() {
  localStorage.setItem(pendingLogoutKey, '1');
  sessionChanged();
  return finishPendingLogout().catch(() => {});
}
