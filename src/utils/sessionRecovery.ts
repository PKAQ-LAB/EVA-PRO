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
