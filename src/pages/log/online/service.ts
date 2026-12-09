import APIS from '@/apis';
import http from '@/utils/http';

export interface OnlineUserItem {
  // 会话标识。
  sessionId: string;
  // 登录账号。
  account?: string;
  // 客户端设备信息。
  device?: string;
  // 发起登录的客户端版本。
  version?: string;
  // 登录时间。
  loginTime?: string | number;
  // 凭据签发时间。
  issuedAt?: string | number;
  // 凭据到期时间。
  expireAt?: string | number;
  // 请求来源地址。
  ip?: string;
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
  // 最后活跃时间。
  lastActiveAt?: string | number;
}

export interface OnlineUserListResponse {
  // 在线用户接口返回的数据。
  data?: OnlineUserItem[];
  // 符合查询条件的总条数。
  total?: number;
  // 请求是否成功。
  success?: boolean;
}

/**
 * 查询在线用户。
 * 按列表条件请求在线会话集合。
 */
export const queryOnlineUsers = (params: Record<string, unknown>) =>
  http.list<OnlineUserListResponse>(APIS.ONLINE_LIST, params);
