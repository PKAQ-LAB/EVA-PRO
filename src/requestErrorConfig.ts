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
import {
  apiPath,
  replayRequest,
  webRequestHeaders,
} from '@/utils/authTransport';
import { dictionaryGeneration } from '@/utils/dictionaryState';
import { trimRequestPayload } from '@/utils/requestPayload';
import {
  SessionRequestInterrupted,
  SharedSessionLost,
} from '@/utils/sessionRecovery';
import { recoverRejected, renewalPath } from '@/utils/tokenRefresh';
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
  success: boolean;
  data: unknown;
  code?: string;
  message?: string;
  errorCode?: number | string;
  errorMessage?: string;
  showType?: ErrorShowType;
}

type RetryableRequestOptions = RequestOptions & {
  url?: string;
  method?: string;
  _retryAuth?: boolean;
  _retryCount?: number;
};

const authRequestPaths = ['/api/auth/login', '/api/auth/logout', renewalPath];

function observeBusinessVersion(
  config: RequestOptions,
  response: {
    headers?: Record<string, unknown>;
    data?: Partial<ResponseStructure>;
    status?: number;
  },
) {
  const path = apiPath(config);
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

const wait = (timeout: number) =>
  new Promise((resolve) => globalThis.setTimeout(resolve, timeout));

async function retryGetRequest(config: RetryableRequestOptions) {
  await wait(300);
  if (config._sessionVersion !== undefined)
    assertSession(config._sessionVersion);
  return replayRequest({
    ...config,
    _retryCount: (config._retryCount ?? 0) + 1,
  });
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
      if (!success) {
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
    errorHandler: (error: any, opts?: { skipErrorHandler?: boolean }) => {
      if (opts?.skipErrorHandler) throw error;
      if (error instanceof SharedSessionLost) return;
      if (error instanceof SessionRequestInterrupted) {
        message.warning(error.message);
        return;
      }
      // 业务错误：errorThrower 抛出的 BizError
      if (error.name === 'BizError') {
        const errorInfo = error.info;
        if (errorInfo) {
          const { errorMessage, errorCode } = errorInfo;
          if (isAuthExpiredCode(errorCode)) {
            redirectToLogin();
            return;
          }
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
      if (!path) return { ...config, withCredentials: false };
      if (config._sessionVersion !== undefined)
        assertSession(config._sessionVersion);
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
      return {
        ...config,
        withCredentials: true,
        _sessionVersion: sessionVersion(),
        _snapshotGeneration:
          config._snapshotGeneration ?? dictionaryGeneration(),
        data: trimRequestPayload(config.data),
        params: trimRequestPayload(config.params),
        headers,
      };
    },
  ],

  // 响应拦截器：忽略其他会话的迟到响应；GET 网络无响应时最多重试一次。
  responseInterceptors: [
    [
      async (response: any) => {
        const config = response?.config;
        if (config?._sessionVersion !== undefined)
          assertSession(config._sessionVersion);
        const path = config && apiPath(config);
        if (path && !authRequestPaths.includes(path) && !logoutPending()) {
          const recovery = recoverRejected(config, response);
          if (recovery) return recovery;
        }
        if (config) observeBusinessVersion(config, response);
        return response;
      },
      async (error: any) => {
        const config = (error?.config || error?.response?.config) as
          | RetryableRequestOptions
          | undefined;
        if (config?._sessionVersion !== undefined)
          assertSession(config._sessionVersion);
        const method = (config?.method || 'GET').toUpperCase();
        const path = config && apiPath(config);
        if (
          config &&
          path &&
          error.response &&
          !authRequestPaths.includes(path) &&
          !logoutPending()
        ) {
          const recovery = recoverRejected(config, error.response);
          if (recovery) return recovery;
        }
        if (config && error?.response)
          observeBusinessVersion(config, error.response);
        const canRetryGet =
          config &&
          method === 'GET' &&
          !error?.response &&
          error?.request &&
          (config._retryCount ?? 0) < 1 &&
          !!path &&
          !authRequestPaths.includes(path) &&
          !config.signal?.aborted &&
          (typeof navigator === 'undefined' || navigator.onLine);
        if (canRetryGet) {
          return retryGetRequest(config);
        }
        throw error;
      },
    ] as any,
  ] as any,
};
