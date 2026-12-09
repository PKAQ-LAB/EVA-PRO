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

type RetryableRequestOptions = RequestOptions & {
  // 重试时使用的原始请求地址。
  url?: string;
  // 决定重试策略的请求方法。
  method?: string;
  // 当前请求是否已经进行过认证恢复。
  _retryAuth?: boolean;
  // 本次请求已消耗的网络重试次数。
  _retryCount?: number;
};

const authRequestPaths = ['/api/auth/login', '/api/auth/logout', renewalPath];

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
 * 短暂等待连接恢复。
 * 为只读请求的一次网络重试留出间隔。
 */
const wait = (timeout: number) =>
  new Promise((resolve) => globalThis.setTimeout(resolve, timeout));

/**
 * 重试未收到响应的查询。
 * 等待后重新核对登录代次，并记录已使用的重试次数。
 */
async function retryGetRequest(config: RetryableRequestOptions) {
  await wait(300);

  // 等待期间切换账号时取消重试。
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

        // 过滤上个账户的成功回包。
        if (config?._sessionVersion !== undefined)
          assertSession(config._sessionVersion);
        const path = config && apiPath(config);

        // 认证入口和退出流程不得再次触发续签。
        if (path && !authRequestPaths.includes(path) && !logoutPending()) {
          const recovery = recoverRejected(config, response);

          // 拦截器接管后不再消费原响应。
          if (recovery) return recovery;
        }

        // 从业务回包中提取可用的版本信息。
        if (config) observeBusinessVersion(config, response);
        return response;
      },
      async (error: any) => {
        const config = (error?.config || error?.response?.config) as
          | RetryableRequestOptions
          | undefined;

        // 旧身份的失败回包不能影响新账户。
        if (config?._sessionVersion !== undefined)
          assertSession(config._sessionVersion);
        const method = (config?.method || 'GET').toUpperCase();
        const path = config && apiPath(config);

        // 检查当前拒绝是否需要复核登录凭据。
        if (
          config &&
          path &&
          error.response &&
          !authRequestPaths.includes(path) &&
          !logoutPending()
        ) {
          const recovery = recoverRejected(config, error.response);

          // 刷新处理中不重复执行普通错误处理。
          if (recovery) return recovery;
        }

        // 保留资源拒绝响应携带的权限变化提示。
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

        // 只有符合网络重试条件的查询才允许补发。
        if (canRetryGet) {
          return retryGetRequest(config);
        }
        throw error;
      },
    ] as any,
  ] as any,
};
