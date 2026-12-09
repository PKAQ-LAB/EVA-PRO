import type { RequestOptions } from '@@/plugin-request/request';
import {
  assertSession,
  isAuthExpiredCode,
  logoutPending,
  redirectToLogin,
  sessionVersion,
  withSessionLock,
} from './authState';
import {
  type AuthResponse,
  apiPath,
  replayRequest,
  webRequestHeaders,
} from './authTransport';
import {
  SessionRequestInterrupted,
  SharedSessionLost,
} from './sessionRecovery';

export const renewalPath = '/api/auth/getAlpha';
let pending: { version: string; task: Promise<void> } | undefined;

/**
 * 确认刷新仍属于发起请求的用户。
 * 用户切换或退出后立即中止，避免旧流程覆盖新状态。
 */
function checkCurrent(version: string) {
  assertSession(version);

  // 已发起退出时禁止刷新旧凭据。
  if (logoutPending()) throw new Error('已退出登录');
}

/**
 * 结束已确认失效的登录。
 * 转到登录页，并让等待刷新结果的调用方停止后续操作。
 */
function expired(): never {
  redirectToLogin();
  throw new SharedSessionLost();
}

/**
 * 判断拒绝是否允许尝试刷新。
 * 同时核对状态码、登录失效业务码和服务端认证拒绝标记。
 */
function rejected(response: AuthResponse) {
  return (
    (response.status === 200 || response.status === 401) &&
    response.data?.success === false &&
    response.data.code === '0x000-00005' &&
    (response.headers?.['x-eva-auth-rejected'] ??
      response.headers?.['X-EVA-Auth-Rejected']) === '1'
  );
}

// 使用原生请求隔离恢复流程，避免再次触发业务拦截器或网络重试。
/**
 * 在刷新与只读复核之间选择请求。
 * 直接使用同源 Cookie，避免认证请求再次进入业务拦截器。
 */
async function exchange(
  version: string,
  action: 'probe' | 'refresh' | 'logoutProbe',
) {
  const refresh = action === 'refresh';
  const check = action === 'logoutProbe' ? assertSession : checkCurrent;
  check(version);
  const response = await fetch(refresh ? renewalPath : '/api/auth/session', {
    method: refresh ? 'POST' : 'GET',
    headers: refresh ? webRequestHeaders : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  const data = await response.json().catch(() => undefined);
  check(version);

  // 服务不可用不能判定账号失效。
  if (response.status >= 500) throw new Error('认证服务暂时不可用');

  // 轮换冲突只能复核当前 Cookie。
  if (refresh && response.status === 409) return false;

  // 仅在服务端确认成功后检查结果。
  if (response.ok && data?.success === true) {
    const user = data.data?.user_info;

    // 身份查询必须返回用户资料，续签成功无需返回令牌。
    if (
      refresh ||
      (user &&
        typeof user === 'object' &&
        !Array.isArray(user) &&
        Object.keys(user).length)
    )
      return true;
  }

  // 确认访问凭据已被认证层拒绝。
  if (
    !refresh &&
    rejected({
      status: response.status,
      data,
      headers: {
        'x-eva-auth-rejected': response.headers.get('x-eva-auth-rejected'),
      },
    })
  )
    return false;

  // 退出复核异常不能触发新的登录跳转。
  if (
    action !== 'logoutProbe' &&
    (response.status === 401 || response.status === 200) &&
    data?.success === false &&
    isAuthExpiredCode(data.code)
  )
    expired();
  throw new Error('未能确认登录状态');
}

// 退出遭遇迟到凭据时，只读确认共享 Cookie。两次明确拒绝才结束待退出状态。
/**
 * 核对迟到退出请求对应的浏览器状态。
 * 连续两次拒绝仅表示本地无法恢复身份，不能据此断言刷新凭据已在服务端撤销。
 */
export async function recheckLogoutSession(version: string) {
  // 当前身份仍可用时允许补做一次退出。
  if (await exchange(version, 'logoutProbe')) return;
  await new Promise((resolve) => setTimeout(resolve, 200));

  // 连续两次明确拒绝才解除本地阻塞。
  if (!(await exchange(version, 'logoutProbe'))) throw new SharedSessionLost();
}

/**
 * 合并同一身份的续签请求。
 * 获得锁后先读取当前身份，若发生并发冲突只复核已有 Cookie。
 */
function renew(version: string) {
  // 同一账号的并发请求共享一次续签。
  if (pending?.version === version) return pending.task;
  const task = withSessionLock(async () => {
    // 排队期间另一标签页可能已完成刷新，先检查当前 Cookie。
    // 其他标签页已续签时不再消耗刷新凭据。
    if (await exchange(version, 'probe')) return;

    // 续签确认成功后停止复核。
    if (await exchange(version, 'refresh')) return;
    // 409 时只读复核，给其他标签页留出接收 Set-Cookie 的时间。
    // 发生冲突后检查其他请求是否已成功。
    if (await exchange(version, 'probe')) return;
    await new Promise((resolve) => setTimeout(resolve, 200));

    // 等待后仍明确拒绝才结束登录。
    if (!(await exchange(version, 'probe'))) expired();
  }).finally(() => {
    // 旧任务完成时不得清理新账号的任务。
    if (pending?.task === task) pending = undefined;
  });
  pending = { version, task };
  return task;
}

/**
 * 处理服务端明确标记的认证拒绝。
 * 确认续签后仅允许重新读取启动身份，不自动重放原业务操作。
 */
export function recoverRejected(
  config: RequestOptions,
  response: AuthResponse,
) {
  // 仅处理明确拒绝且未重试、未取消的请求。
  if (!rejected(response) || config._retryAuth || config.signal?.aborted)
    return;
  const version = config._sessionVersion ?? sessionVersion();
  return renew(version).then(() => {
    checkCurrent(version);

    // 只重试启动身份读取，防止跨身份重放业务请求。
    if (
      config.signal?.aborted ||
      apiPath(config) !== '/api/auth/session' ||
      (config.method || 'GET').toUpperCase() !== 'GET'
    )
      throw new SessionRequestInterrupted();
    // 仅重试身份恢复。无法证明共享 Cookie 的租户与原请求一致，业务读写都由用户重发。
    return replayRequest({ ...config, _retryAuth: true, _retryCount: 1 });
  });
}
