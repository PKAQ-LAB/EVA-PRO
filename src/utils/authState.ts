import { history } from '@umijs/max';
import { message } from 'antd';
import { beginDictionarySession } from './dictionaryState';
import { loginExpiredCodes } from './responseCodes';

// 会话过期、账号锁定、登录被替换、租户授权失效或权限版本变更。
export const authExpiredCodes = new Set([
  ...loginExpiredCodes,
  '0x000-00003',
  '0x000-00011',
  '0x000-00012',
  '0x000-00023',
  '0x00200-00003',
  '0x00200-00009',
  '0x00200-00010',
  '0x00200-00011',
]);

let redirectingToLogin: object | undefined;

/**
 * 识别需要重新登录的业务码。
 * 只匹配已约定的失效状态，资源拒绝不等同于登录失效。
 */
export function isAuthExpiredCode(code?: string | number) {
  return code !== undefined && authExpiredCodes.has(String(code));
}

/**
 * 提取认证错误码。
 * 兼容业务异常和网络库响应，统一返回字符串便于匹配。
 */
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

/**
 * 获取用户可读的错误提示。
 * 优先保留服务端业务说明，再回退到客户端异常消息。
 */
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

/**
 * 判定请求是否失去身份。
 * 优先看 HTTP 状态，避免把权限不足和服务不可用误判为退出。
 */
export function isAuthExpiredError(error: unknown) {
  const payload = (error ?? {}) as { response?: { status?: number } };

  // 有明确 HTTP 错误时区分未授权和服务故障。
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

/**
 * 读取当前浏览器的登录代次。
 * 仅用来识别迟到请求，不参与后端身份认证。
 */
export const sessionVersion = () =>
  localStorage.getItem(sessionVersionKey) || '';

/**
 * 检查是否仍需撤销上次登录。
 * 存在本地待办时禁止恢复旧身份或覆盖旧凭据。
 */
export const logoutPending = () =>
  localStorage.getItem(pendingLogoutKey) !== null;

/** 失效确认后的首次登录页启动直接展示表单，随后刷新仍会重新验证。 */
/**
 * 识别失效后首次进入登录页。
 * 消费一次性标记，避免登录页立即重复验证刚被拒绝的身份。
 */
export function consumeLoginRedirect(pathname: string) {
  const version = sessionStorage.getItem(loginRedirectKey);

  // 没有失效跳转记录时仍需正常校验身份。
  if (version === null) return false;
  sessionStorage.removeItem(loginRedirectKey);
  return pathname === '/user/login' && version === sessionVersion();
}

/**
 * 拦截过期的异步结果。
 * 请求期间发生账号切换时，不允许旧响应修改新页面。
 */
export function assertSession(version: string) {
  // 拒绝上一登录周期的异步回包。
  if (version !== sessionVersion()) throw new Error('登录状态已变更');
}

export const sessionWriterKey = 'eva.session.traffic.rotation';
export const sessionLeaseMs = 30000;
let mutationTail: Promise<unknown> | undefined;

/**
 * 检查不支持 Web Locks 的标签留下的临时占用记录。
 * 页面异常关闭后记录自动过期，时钟回拨或无效记录也不能一直阻塞请求。
 */
export function sessionOccupied(key: string) {
  const remaining =
    Number(localStorage.getItem(key)?.split(':')[0]) - Date.now();
  return remaining > 0 && remaining <= sessionLeaseMs;
}

/**
 * 在没有浏览器锁时避让其他标签的凭据变更。
 * 临时记录只用于协调时机，不作为登录身份或重放依据。
 */
async function runMutation<T>(operation: () => Promise<T>) {
  const deadline = Date.now() + sessionLeaseMs;

  // 先等待已有的轮换、登录或退出响应写回浏览器 Cookie。
  while (sessionOccupied(sessionWriterKey)) {
    // 占用长期未解除时保留退出待办，避免并发覆盖凭据。
    if (Date.now() >= deadline) throw new Error('等待登录状态变更超时');
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const claim = `${Date.now() + sessionLeaseMs}:${id}`;
  localStorage.setItem(sessionWriterKey, claim);
  try {
    // 其他标签抢先登记时不继续修改凭据。
    if (localStorage.getItem(sessionWriterKey) !== claim)
      throw new Error('其他页面正在更新登录状态');
    return await operation();
  } finally {
    // 不清除其他页面后来设置的占用标记。
    if (localStorage.getItem(sessionWriterKey) === claim)
      localStorage.removeItem(sessionWriterKey);
  }
}

/**
 * 串行处理登录状态变更。
 * 优先使用跨标签锁，退化时同页排队，前一任务失败也必须允许撤销最新 Cookie。
 */
export function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  // 浏览器提供的独占锁能在多个同源标签之间串行执行。
  if (navigator.locks)
    return navigator.locks.request('eva.session.mutation', operation);
  const task = mutationTail
    ? mutationTail.then(() => runMutation(operation))
    : runMutation(operation);
  const tail = task.then(
    () => {},
    () => {},
  );
  mutationTail = tail;
  return task.finally(() => {
    // 后续请求已排队时不能提前清空队尾。
    if (mutationTail === tail) mutationTail = undefined;
  });
}

/**
 * 广播身份变化。
 * 更新本地登录代次，并清除之前账号的页面快照。
 */
export function sessionChanged() {
  redirectingToLogin = undefined;
  localStorage.setItem(
    sessionVersionKey,
    crypto.getRandomValues(new Uint32Array(4)).join('-'),
  );
  clearAuthState();
}

/**
 * 清除本地身份痕迹。
 * 重置字典周期并移除旧登录缓存，服务端凭据由退出接口处理。
 */
export function clearAuthState() {
  beginDictionarySession();

  // 逐项移除旧版凭据和页面身份缓存。
  for (const key of [
    'eva_access_token',
    'eva_refresh_token',
    'eva_current_user',
    'eva_login_menus',
  ]) {
    window.sessionStorage.removeItem(key);
  }
}

/**
 * 提示用户重新登录。
 * 合并并发失效通知，重新登录后不执行旧页面的延迟跳转。
 */
export function redirectToLogin() {
  // 同批失效请求共用一次提示和跳转。
  if (redirectingToLogin) return;
  const redirectTask = {};
  const version = sessionVersion();
  redirectingToLogin = redirectTask;
  clearAuthState();
  const { pathname, search, hash } = history.location;

  // 当前已在登录页时无需再次跳转。
  if (pathname === '/user/login') return;
  const redirect = encodeURIComponent(`${pathname}${search}${hash}`);
  message.error({
    content: '请重新登录',
    duration: 1,
    onClose: () => {
      // 整页跳转清空 Umi 旧用户状态，新登录会使旧回调失效。
      // 取消其他账号或过期通知触发的跳转。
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

/**
 * 校验登录后要返回的页面。
 * 只接受站内业务地址，避免跳转外站或重复进入登录流程。
 */
export function getLoginReturnPath(fallback: string) {
  const requested = new URLSearchParams(history.location.search).get(
    'redirect',
  );

  // 拒绝外部网址、协议相对路径及反斜杠绕过。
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
