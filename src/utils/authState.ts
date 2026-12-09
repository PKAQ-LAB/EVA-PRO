import { history } from '@umijs/max';
import { message } from 'antd';
import { beginDictionarySession } from './dictionaryState';

export const authExpiredCodes = new Set([
  '0x000-00003',
  '0x000-00005',
  '0x000-00011',
  '0x000-00012',
  '0x000-00023',
]);

let redirectingToLogin: object | undefined;

export function isAuthExpiredCode(code?: string | number) {
  return code !== undefined && authExpiredCodes.has(String(code));
}

export function getErrorCode(error: unknown): string | undefined {
  const payload = error as {
    code?: string;
    errorCode?: string | number;
    info?: { code?: string; errorCode?: string | number };
    data?: { code?: string; errorCode?: string | number };
    response?: {
      status?: number;
      data?: { code?: string; errorCode?: string | number };
    };
  };
  const code =
    payload.info?.code ??
    payload.info?.errorCode ??
    payload.data?.code ??
    payload.data?.errorCode ??
    payload.response?.data?.code ??
    payload.response?.data?.errorCode ??
    payload.code ??
    payload.errorCode;
  return code === undefined ? undefined : String(code);
}

export function getErrorMessage(error: unknown) {
  const payload = error as {
    message?: string;
    info?: { message?: string; errorMessage?: string };
    data?: { message?: string; errorMessage?: string };
    response?: { data?: { message?: string; errorMessage?: string } };
  };
  return (
    payload.info?.message ||
    payload.info?.errorMessage ||
    payload.data?.message ||
    payload.data?.errorMessage ||
    payload.response?.data?.message ||
    payload.response?.data?.errorMessage ||
    payload.message
  );
}

export function isAuthExpiredError(error: unknown) {
  const payload = (error ?? {}) as { response?: { status?: number } };
  if (payload?.response?.status && payload.response.status >= 400) {
    return payload.response.status === 401;
  }
  return (
    payload.response?.status === 401 || isAuthExpiredCode(getErrorCode(error))
  );
}

// 此版本号只区分浏览器内的账号切换，不能用来认证。
export const sessionVersionKey = 'eva.session.version';
export const pendingLogoutKey = 'eva.session.pendingLogout';
const loginRedirectKey = 'eva.session.loginRedirect';
export const sessionVersion = () =>
  localStorage.getItem(sessionVersionKey) || '';
export const logoutPending = () =>
  localStorage.getItem(pendingLogoutKey) !== null;

/** 失效确认后的首次登录页启动直接展示表单，随后刷新仍会重新验证。 */
export function consumeLoginRedirect(pathname: string) {
  const version = sessionStorage.getItem(loginRedirectKey);
  if (version === null) return false;
  sessionStorage.removeItem(loginRedirectKey);
  return pathname === '/user/login' && version === sessionVersion();
}

export function assertSession(version: string) {
  if (version !== sessionVersion()) throw new Error('登录状态已变更');
}

export function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks
    ? navigator.locks.request('eva.session.mutation', operation)
    : operation();
}

export function sessionChanged() {
  redirectingToLogin = undefined;
  localStorage.setItem(
    sessionVersionKey,
    crypto.getRandomValues(new Uint32Array(4)).join('-'),
  );
  clearAuthState();
}

export function clearAuthState() {
  beginDictionarySession();
  for (const key of [
    'eva_access_token',
    'eva_refresh_token',
    'eva_current_user',
    'eva_login_menus',
  ]) {
    window.sessionStorage.removeItem(key);
  }
}

export function redirectToLogin() {
  if (redirectingToLogin) return;
  const redirectTask = {};
  const version = sessionVersion();
  redirectingToLogin = redirectTask;
  clearAuthState();
  const { pathname, search, hash } = history.location;
  if (pathname === '/user/login') return;
  const redirect = encodeURIComponent(`${pathname}${search}${hash}`);
  message.error({
    content: '请重新登录',
    duration: 1,
    onClose: () => {
      // 整页跳转清空 Umi 旧用户状态，新登录会使旧回调失效。
      if (redirectingToLogin !== redirectTask || sessionVersion() !== version)
        return;
      sessionStorage.setItem(loginRedirectKey, version);
      window.history.replaceState(
        null,
        '',
        `/#/user/login?redirect=${redirect}`,
      );
      window.location.reload();
    },
  });
}

export function getLoginReturnPath(fallback: string) {
  const requested = new URLSearchParams(history.location.search).get(
    'redirect',
  );
  if (
    !requested?.startsWith('/') ||
    requested.startsWith('//') ||
    requested.includes('\\')
  )
    return fallback;
  const url = new URL(requested, window.location.origin);
  const target = url.hash.startsWith('#/')
    ? url.hash.slice(1)
    : `${url.pathname}${url.search}${url.hash}`;
  let pathname: string;
  try {
    pathname = decodeURIComponent(target.split(/[?#]/)[0]).toLowerCase();
  } catch {
    return fallback;
  }
  return pathname === '/' ||
    pathname === '/user' ||
    pathname.startsWith('/user/') ||
    pathname.startsWith('//') ||
    pathname.includes('\\')
    ? fallback
    : target;
}
