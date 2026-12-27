import type { AuthLoginResult } from '@/services/auth';
import { assertSession, logoutPending, redirectToLogin } from './authState';
import {
  loginExpiredCode,
  loginExpiredCodes,
  responseSucceeded,
} from './responseCodes';

/**
 * 判断是否需要核实共享凭据。
 * 仅对未指定业务原因或明确登录失效的未授权响应进行复核。
 */
export function needsSessionCheck(error: unknown) {
  const response = (
    error as { response?: { status?: number; data?: { code?: string } } }
  )?.response;
  return (
    response?.status === 401 &&
    (response.data?.code === undefined ||
      loginExpiredCodes.has(response.data.code))
  );
}

/**
 * 用户身份已恢复但原业务操作中止。
 * 共享凭据可能已经改变，用户需核对身份后再操作。
 */
export class SessionRequestInterrupted extends Error {
  /**
   * 提示用户重新操作。
   * 明确区分身份恢复成功和业务提交成功。
   */
  constructor() {
    super('已确认当前登录状态，请重新执行本次操作');
  }
}

/**
 * 浏览器已无法恢复有效登录。
 * 向调用方传递统一失效信号，避免重复撤销或重复提示。
 */
export class SharedSessionLost extends Error {
  readonly code = loginExpiredCode;

  /**
   * 标记登录不可恢复。
   * 通过标准失效提示通知调用方结束本轮校验。
   */
  constructor() {
    super('当前浏览器已无法恢复会话，请重新登录');
  }
}

let checking: { version: string; task: Promise<AuthLoginResult> } | undefined;

/**
 * 确认当前共享 Cookie 能否恢复身份。
 * 仅在明确拒绝时进行第二次读取，网络故障保留原状态。
 */
async function probe(version: string) {
  // 仅对明确的身份拒绝补做一次检查。
  for (let attempt = 0; attempt < 2; attempt++) {
    // 让其他标签页有时间接收新的 Cookie。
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

    // 只认可带有完整用户信息的响应。
    if (
      response.ok &&
      responseSucceeded(data?.success, data?.code) &&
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

    // 网络故障和服务端异常不能触发退出。
    if (!needsSessionCheck(failure)) throw failure;
  }
  assertSession(version);

  // 用户已主动退出时无需重复提示。
  if (!logoutPending()) redirectToLogin();
  throw new SharedSessionLost();
}

/**
 * 合并同一身份的并发复核。
 * 共享正在执行的查询，结束时只清理对应代次的任务。
 */
export function recheckSharedSession(version: string) {
  // 相同登录周期共用正在进行的验证。
  if (checking?.version === version) return checking.task;
  const task = probe(version).finally(() => {
    // 旧任务完成时不得覆盖新的检查任务。
    if (checking?.task === task) checking = undefined;
  });
  checking = { version, task };
  return task;
}
