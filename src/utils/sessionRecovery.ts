import type { AuthLoginResult } from '@/services/auth';
import { assertSession, logoutPending, redirectToLogin } from './authState';

export function needsSessionCheck(error: unknown) {
  const response = (
    error as { response?: { status?: number; data?: { code?: string } } }
  )?.response;
  return (
    response?.status === 401 &&
    (response.data?.code === undefined || response.data.code === '0x000-00005')
  );
}

export class SessionRequestInterrupted extends Error {
  constructor() {
    super('已确认当前登录状态，请重新执行本次操作');
  }
}

export class SharedSessionLost extends Error {
  readonly code = '0x000-00005';
  constructor() {
    super('当前浏览器已无法恢复会话，请重新登录');
  }
}

let checking: { version: string; task: Promise<AuthLoginResult> } | undefined;

async function probe(version: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 200));
    assertSession(version);
    // 直接读取共享 Cookie 状态，避免进入 Umi 的刷新和重试链。
    const response = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    const data = await response.json().catch(() => undefined);
    assertSession(version);
    const user = data?.data?.user_info;
    if (
      response.ok &&
      (data?.success === true ||
        (data?.success === undefined && data?.code === '0000')) &&
      user &&
      typeof user === 'object' &&
      !Array.isArray(user) &&
      Object.keys(user).length
    ) {
      return data as AuthLoginResult;
    }
    const failure = Object.assign(
      new Error(data?.message || '暂时无法验证登录状态'),
      { response: { status: response.status, data } },
    );
    if (!needsSessionCheck(failure)) throw failure;
  }
  assertSession(version);
  if (!logoutPending()) redirectToLogin();
  throw new SharedSessionLost();
}

export function recheckSharedSession(version: string) {
  if (checking?.version === version) return checking.task;
  const task = probe(version).finally(() => {
    if (checking?.task === task) checking = undefined;
  });
  checking = { version, task };
  return task;
}
