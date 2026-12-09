import type { RequestOptions } from '@@/plugin-request/request';
import { request } from '@umijs/max';
import {
  assertSession,
  logoutPending,
  sessionVersion,
  withSessionLock,
} from './authState';
import { needsSessionCheck, recheckSharedSession } from './sessionRecovery';

export const webRequestHeaders = { 'X-EVA-Request': '1' };

/**
 * 限定认证拦截器的作用范围。
 * 同时校验基础地址和最终路径，避免向外部服务附带应用认证设置。
 */
export function apiPath(config: RequestOptions): string | undefined {
  // 缺少地址时不参与认证。
  if (!config.url) return;
  const base = new URL(config.baseURL || '/', window.location.origin);

  // 外部基础地址不得携带应用凭据。
  if (base.origin !== window.location.origin) return;
  const target = new URL(config.url, base);

  // 仅处理同源业务接口。
  if (target.origin === base.origin && target.pathname.startsWith('/api/'))
    return target.pathname;
  return undefined;
}

/**
 * 在既有拦截链中重新提交允许重试的请求。
 * 保留调用方需要的响应和请求参数，避免重复弹出错误消息。
 */
export async function replayRequest(config: RequestOptions) {
  const { url, ...options } = config;
  // 响应拦截器的调用方仍需解析一次 Axios 响应。
  // 无法定位原请求时禁止重试。
  if (!url) throw new Error('请求缺少 URL');
  return request(url, {
    ...options,
    getResponse: true,
    skipErrorHandler: true,
  });
}

const rotationKey = 'eva.session.rotateAt';
const interval = 10 * 60 * 1000;
type RotationSchedule = { version: string; generation: number; at: number };

/**
 * 读取本机的会话轮换计划。
 * 只接收与当前登录代次对应且具有有效时间的计划。
 */
function rotationSchedule(): RotationSchedule | undefined {
  try {
    const schedule = JSON.parse(
      localStorage.getItem(rotationKey) || 'null',
    ) as RotationSchedule | null;

    // 其他登录代次或非法时间不可参与本轮计划。
    if (schedule?.version === sessionVersion() && Number.isFinite(schedule.at))
      return schedule;
  } catch {
    // 非法或旧版计划在下一次服务端会话验证后覆盖。
  }
  return undefined;
}

/**
 * 更新下次轮换时间。
 * 忽略旧代次响应，未指定时间时按默认间隔安排。
 */
export function recordRotation(rotateAt?: number, generation = 0) {
  // 忽略较早会话的迟到响应。
  if (generation < (rotationSchedule()?.generation ?? 0)) return;
  localStorage.setItem(
    rotationKey,
    JSON.stringify({
      version: sessionVersion(),
      generation,
      at: Number.isFinite(rotateAt) ? rotateAt : Date.now() + interval,
    }),
  );
}

/**
 * 监听用户活动并按需轮换会话。
 * 只有真实交互且已到轮换时间才发起请求，网络失败后短暂冷却。
 */
export function watchSessionActivity() {
  let busy = false;
  let retryAfter = 0;

  /**
   * 判断会话能否轮换。
   * 退出未办结或尚未到期时跳过请求。
   */
  const due = () =>
    !logoutPending() && Date.now() >= (rotationSchedule()?.at ?? Infinity);

  /**
   * 处理一次真实用户交互。
   * 检查轮换条件并串行更新凭据，结果不确定时只读复核。
   */
  const activity = (event: Event) => {
    // 过滤合成交互、重复触发和冷却期内的操作。
    if (!event.isTrusted || busy || Date.now() < retryAfter || !due()) return;
    busy = true;
    const version = sessionVersion();
    void withSessionLock(async () => {
      assertSession(version);

      // 等待跨标签锁期间其他页面可能已完成轮换。
      if (!due()) return;
      // 即使连接中断，服务端也可能已完成轮换；只读确认，避免重复提交。
      const response = await fetch('/api/auth/rotate', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: webRequestHeaders,
        signal: AbortSignal.timeout(8000),
      }).catch(() => undefined);
      const payload = await response?.json().catch(() => undefined);
      assertSession(version);

      // 成功后按服务端返回的时间安排下一次轮换。
      if (
        response?.ok &&
        (payload?.success === true ||
          (payload?.success === undefined && payload?.code === '0000'))
      ) {
        recordRotation(payload.data?.rotateAt, payload.data?.generation);
        return;
      }

      // 响应丢失或凭据竞争时先检查当前登录。
      if (
        !response ||
        response.ok ||
        needsSessionCheck({
          response: { status: response.status, data: payload },
        })
      ) {
        const snapshot = await recheckSharedSession(version);
        assertSession(version);
        recordRotation(snapshot.data?.rotateAt, snapshot.data?.generation);
      }
    })
      .catch(() => {})
      .finally(() => {
        retryAfter = Date.now() + 30000;
        busy = false;
      });
  };
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

  // 监听用户实际使用页面的交互。
  for (const name of events)
    window.addEventListener(name, activity, { passive: true });
  return () => {
    // 页面卸载后解除全部监听。
    for (const name of events) window.removeEventListener(name, activity);
  };
}
