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

export function apiPath(config: RequestOptions): string | undefined {
  if (!config.url) return;
  const base = new URL(config.baseURL || '/', window.location.origin);
  if (base.origin !== window.location.origin) return;
  const target = new URL(config.url, base);
  if (target.origin === base.origin && target.pathname.startsWith('/api/'))
    return target.pathname;
  return undefined;
}

export async function replayRequest(config: RequestOptions) {
  const { url, ...options } = config;
  // 响应拦截器的调用方仍需解析一次 Axios 响应。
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
function rotationSchedule(): RotationSchedule | undefined {
  try {
    const schedule = JSON.parse(
      localStorage.getItem(rotationKey) || 'null',
    ) as RotationSchedule | null;
    if (schedule?.version === sessionVersion() && Number.isFinite(schedule.at))
      return schedule;
  } catch {
    // 非法或旧版计划在下一次服务端会话验证后覆盖。
  }
  return undefined;
}

export function recordRotation(rotateAt?: number, generation = 0) {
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

export function watchSessionActivity() {
  let busy = false;
  let retryAfter = 0;
  const due = () =>
    !logoutPending() && Date.now() >= (rotationSchedule()?.at ?? Infinity);
  const activity = (event: Event) => {
    if (!event.isTrusted || busy || Date.now() < retryAfter || !due()) return;
    busy = true;
    const version = sessionVersion();
    void withSessionLock(async () => {
      assertSession(version);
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
      if (
        response?.ok &&
        (payload?.success === true ||
          (payload?.success === undefined && payload?.code === '0000'))
      ) {
        recordRotation(payload.data?.rotateAt, payload.data?.generation);
        return;
      }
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
  for (const name of events)
    window.addEventListener(name, activity, { passive: true });
  return () => {
    for (const name of events) window.removeEventListener(name, activity);
  };
}
