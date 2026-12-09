/** 对应现有 LoginLogVo；Long 沿服务端序列化约定保留字符串。 */
export interface LoginLogItem {
  // 登录日志标识。
  id: string;
  // 所属租户标识。
  tenantId?: string;
  // 用户标识。
  userId?: string;
  // 登录账号。
  account?: string;
  // 登录当时保存的用户姓名，历史记录可能为空。
  userName?: string | null;
  // 登录方式。
  loginType?: string;
  // 本次登录是否成功。
  success?: boolean;
  // 登录失败原因。
  failReason?: string;
  // 请求来源地址。
  ip?: string;
  // 客户端用户代理信息。
  userAgent?: string;
  // 客户端设备信息。
  device?: string;
  // 发起登录的客户端版本。
  version?: string;
  // 会话标识。
  sessionId?: string;
  // 设备类型。
  deviceType?: string;
  // 设备型号。
  deviceModel?: string;
  // 操作系统名称。
  osName?: string;
  // 操作系统版本。
  osVersion?: string;
  // 浏览器名称。
  browserName?: string;
  // 浏览器版本。
  browserVersion?: string;
  // 设备指纹。
  deviceFingerprint?: string;
  // 登录风险标记。
  riskFlags?: string;
  // 最后活跃时间。
  lastActiveAt?: string;
  // 会话退出时间。
  logoutAt?: string;
  // 会话结束原因。
  logoutReason?: string;
  // 登录日志记录时间。
  utcCreate?: string;
}

export interface LoginLogQuery {
  // 登录账号。
  account?: string;
  // 按登录日志保存的姓名筛选。
  userName?: string;
  // 按登录成功或失败筛选。
  success?: boolean;
  // 查询起始时间。
  begin?: string;
  // 查询结束时间。
  end?: string;
  // 列表当前页码。
  current?: number;
  // 每页记录数。
  pageSize?: number;
}
