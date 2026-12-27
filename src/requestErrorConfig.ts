import type { RequestOptions } from '@@/plugin-request/request';
import type { RequestConfig } from '@umijs/max';
import { getIntl } from '@umijs/max';
import { message, notification } from 'antd';
import APIS from '@/apis';
import {
  assertSession,
  isAuthExpiredCode,
  logoutPending,
  redirectToLogin,
  sessionVersion,
} from '@/utils/authState';
import { dictionaryGeneration } from '@/utils/dictionaryState';
import { trimRequestPayload } from '@/utils/requestPayload';
import { responseSucceeded } from '@/utils/responseCodes';
import {
  needsSessionCheck,
  recheckSharedSession,
  SessionRequestInterrupted,
  SharedSessionLost,
} from '@/utils/sessionRecovery';
import { sessionAdapter } from '@/utils/sessionTraffic';
import { apiPath, webRequestHeaders } from '@/utils/tokenRefresh';
import { sessionVersions } from '@/utils/versionSync';
import defaultSettings from '../config/defaultSettings';

// 错误处理方案： 错误类型
enum ErrorShowType {
  SILENT = 0,
  WARN_MESSAGE = 1,
  ERROR_MESSAGE = 2,
  NOTIFICATION = 3,
  REDIRECT = 9,
}
// 与后端约定的响应数据格式
interface ResponseStructure {
  // 本次操作是否成功。
  success: boolean;
  // 当前接口返回的业务数据。
  data: unknown;
  // 服务端业务状态码。
  code?: string;
  // 服务端返回的结果说明。
  message?: string;
  // 统一错误处理使用的业务码。
  errorCode?: number | string;
  // 展示给用户的错误原因。
  errorMessage?: string;
  // 错误提示的展示方式。
  showType?: ErrorShowType;
}

const authRequestPaths = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/rotate',
];

/**
 * 判断是否需要更新字典或菜单权限。
 * 仅接纳同一登录周期的业务响应，避免后台同步请求递归触发。
 */
function observeBusinessVersion(
  config: RequestOptions,
  response: {
    // 认证层标记所在的响应头。
    headers?: Record<string, unknown>;
    // 当前接口返回的业务数据。
    data?: Partial<ResponseStructure>;
    // 服务端返回的 HTTP 状态码。
    status?: number;
  },
) {
  const path = apiPath(config);

  // 排除过期身份、认证接口和服务故障等不可靠的版本信息。
  if (
    !path ||
    config._snapshotGeneration !== dictionaryGeneration() ||
    authRequestPaths.includes(path) ||
    [
      '/api/auth/fetchDicts',
      '/api/auth/fetchMenus',
      '/api/auth/session',
    ].includes(path) ||
    response.status === 401 ||
    (response.status !== undefined && response.status >= 500) ||
    isAuthExpiredCode(response.data?.code)
  )
    return;

  // 字典页保存成功后会显式刷新，保留无版本头时的行为，避免同一笔写入触发两次请求。
  const afterDictionaryWrite =
    config.method?.toUpperCase() === 'POST' &&
    response.data?.success === true &&
    (path === APIS.DICT_EDIT || path.startsWith(`${APIS.DICT_DEL}/`));
  sessionVersions().observe(response.headers, undefined, afterDictionaryWrite);
}

/**
 * @name 错误处理
 * pro 自带的错误处理 + EVA-PRO 增强：
 * - HTTP 状态错误 → message.error (含 status 与 服务端 message)
 * - 完全无响应 → notification.error (网络异常)
 * - 业务错误 (success=false) → 由 errorThrower 抛 BizError 后按 showType 处理
 * @doc https://umijs.org/docs/max/request#配置
 */
export const errorConfig: RequestConfig = {
  errorConfig: {
    /**
     * 将失败响应转换为业务异常。
     * 保留业务码和提示方式供页面或统一处理器判断。
     */
    errorThrower: (res) => {
      const {
        success,
        data,
        code,
        message,
        errorCode,
        errorMessage,
        showType,
      } = res as unknown as ResponseStructure;

      // 失败业务响应须由调用方或统一提示处理。
      if (!responseSucceeded(success, code)) {
        const bizMessage = errorMessage || message || '操作失败';
        const error: Error & {
          info?: ResponseStructure;
        } = new Error(bizMessage);
        error.name = 'BizError';
        error.info = {
          success,
          data,
          code,
          message,
          errorCode: errorCode ?? code,
          errorMessage: bizMessage,
          showType,
        };
        throw error;
      }
    },

    /**
     * 统一处理请求失败。
     * 区分身份失效、操作中断和普通业务异常，避免重复提示。
     */
    errorHandler: (error: any, opts?: { skipErrorHandler?: boolean }) => {
      // 调用方自行处理时保留原始异常。
      if (opts?.skipErrorHandler) throw error;

      // 已经确认失效的会话无需再次提示。
      if (error instanceof SharedSessionLost) return;

      // 提醒用户确认当前身份后重新操作。
      if (error instanceof SessionRequestInterrupted) {
        message.warning(error.message);
        return;
      }
      // 业务错误：errorThrower 抛出的 BizError
      // 根据服务端业务码决定提示方式。
      if (error.name === 'BizError') {
        const errorInfo = error.info;

        // 只处理带有业务详情的异常。
        if (errorInfo) {
          const { errorMessage, errorCode } = errorInfo;

          // 身份已失效时优先引导重新登录。
          if (isAuthExpiredCode(errorCode)) {
            redirectToLogin();
            return;
          }

          // 按服务端约定选择静默、提示或跳转。
          switch (errorInfo.showType) {
            case ErrorShowType.SILENT:
              break;
            case ErrorShowType.WARN_MESSAGE:
              message.warning(errorMessage);
              break;
            case ErrorShowType.ERROR_MESSAGE:
              message.error(errorMessage);
              break;
            case ErrorShowType.NOTIFICATION:
              notification.open({
                title: String(errorCode ?? ''),
                description: errorMessage,
              });
              break;
            case ErrorShowType.REDIRECT:
              window.location.href = '/user/login';
              break;
            default:
              message.error(errorMessage);
          }
        }
      } else if (error.response) {
        // HTTP 状态码异常
        const { status, data } = error.response;
        const detail = data?.message;

        // 明确未授权时停止当前操作。
        if (status === 401) {
          redirectToLogin();
          return;
        }
        message.error(detail || `[${status}] 网络错误，无法连接服务器`);
      } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
        message.error(
          getIntl().formatMessage({
            id: 'app.request.offline',
            defaultMessage:
              'Network unavailable. Please check your connection and try again.',
          }),
        );
      } else if (error.request) {
        // 请求已发出，没有响应
        notification.error({
          title: '网络异常',
          description: '您的网络发生异常，无法连接服务器',
        });
      } else {
        message.error('请求异常，请稍后重试');
      }
    },
  },

  // 请求拦截器：补全标准 Header（Accept / Content-Type / device / version）
  requestInterceptors: [
    (config: RequestOptions) => {
      const path = apiPath(config);

      // 外部请求不附带应用认证配置。
      if (!path) return { ...config, withCredentials: false };

      // 重试前校验原请求所属的登录周期。
      if (config._sessionVersion !== undefined)
        assertSession(config._sessionVersion);

      // 退出未完成时不允许继续访问业务接口。
      if (logoutPending() && !authRequestPaths.includes(path))
        throw new Error('已退出登录');
      const write = !['GET', 'HEAD', 'OPTIONS'].includes(
        (config.method || 'GET').toUpperCase(),
      );
      const headers = {
        Accept: 'application/json',
        ...(config.data instanceof FormData
          ? {}
          : { 'Content-Type': 'application/json; charset=utf-8' }),
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        device: 'pc',
        version: defaultSettings.version ?? '',
        ...(config.headers || {}),
        ...(write ? webRequestHeaders : {}),
      };
      const version = sessionVersion();
      return {
        ...config,
        withCredentials: true,
        _sessionVersion: version,
        adapter: authRequestPaths.includes(path)
          ? config.adapter
          : sessionAdapter(config.adapter, version),
        _snapshotGeneration:
          config._snapshotGeneration ?? dictionaryGeneration(),
        data: trimRequestPayload(config.data),
        params: trimRequestPayload(config.params),
        headers,
      };
    },
  ],

  // 丢弃其他登录周期的迟到响应，无法证明原身份时不重放任何请求。
  responseInterceptors: [
    [
      async (response: any) => {
        const config = response?.config;

        // 过滤上个账户的成功回包。
        if (config?._sessionVersion !== undefined)
          assertSession(config._sessionVersion);

        // 从业务回包中提取可用的版本信息。
        if (config) observeBusinessVersion(config, response);
        return response;
      },
      async (error: any) => {
        const config = (error?.config || error?.response?.config) as
          | RequestOptions
          | undefined;

        // 旧身份的失败回包不能影响新账户。
        if (config?._sessionVersion !== undefined)
          assertSession(config._sessionVersion);
        const path = config && apiPath(config);

        // 检查当前拒绝是否需要复核登录凭据。
        if (
          config &&
          path &&
          path !== '/api/auth/session' &&
          !authRequestPaths.includes(path) &&
          !logoutPending() &&
          needsSessionCheck(error)
        ) {
          const version = config._sessionVersion ?? sessionVersion();
          await recheckSharedSession(version);
          assertSession(version);
          // HttpOnly Cookie 对脚本不可见，恢复响应也没有租户或设备编号。
          // 中止原操作，避免在另一个仍然有效的身份下重新读取或写入。
          throw new SessionRequestInterrupted();
        }

        // 保留资源拒绝响应携带的权限变化提示。
        if (config && error?.response)
          observeBusinessVersion(config, error.response);
        throw error;
      },
    ] as any,
  ] as any,
};
