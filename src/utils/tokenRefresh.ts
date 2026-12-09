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

function checkCurrent(version: string) {
  assertSession(version);
  if (logoutPending()) throw new Error('已退出登录');
}

function expired(): never {
  redirectToLogin();
  throw new SharedSessionLost();
}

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
  if (response.status >= 500) throw new Error('认证服务暂时不可用');
  if (refresh && response.status === 409) return false;
  if (response.ok && data?.success === true) {
    const user = data.data?.user_info;
    if (
      refresh ||
      (user &&
        typeof user === 'object' &&
        !Array.isArray(user) &&
        Object.keys(user).length)
    )
      return true;
  }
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
export async function recheckLogoutSession(version: string) {
  if (await exchange(version, 'logoutProbe')) return;
  await new Promise((resolve) => setTimeout(resolve, 200));
  if (!(await exchange(version, 'logoutProbe'))) throw new SharedSessionLost();
}

function renew(version: string) {
  if (pending?.version === version) return pending.task;
  const task = withSessionLock(async () => {
    // 排队期间另一标签页可能已完成刷新，先检查当前 Cookie。
    if (await exchange(version, 'probe')) return;
    if (await exchange(version, 'refresh')) return;
    // 409 时只读复核，给其他标签页留出接收 Set-Cookie 的时间。
    if (await exchange(version, 'probe')) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (!(await exchange(version, 'probe'))) expired();
  }).finally(() => {
    if (pending?.task === task) pending = undefined;
  });
  pending = { version, task };
  return task;
}

export function recoverRejected(
  config: RequestOptions,
  response: AuthResponse,
) {
  if (!rejected(response) || config._retryAuth || config.signal?.aborted)
    return;
  const version = config._sessionVersion ?? sessionVersion();
  return renew(version).then(() => {
    checkCurrent(version);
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
