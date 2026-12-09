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
    (response.data?.code === undefined || response.data.code === '0x000-00005')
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
  readonly code = '0x000-00005';

  /**
   * 标记登录不可恢复。
   * 通过标准失效提示通知调用方结束本轮校验。
   */
  constructor() {
    super('当前浏览器已无法恢复会话，请重新登录');
  }
}
