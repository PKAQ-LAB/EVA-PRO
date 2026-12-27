import { request } from '@umijs/max';
import { getErrorCode, isAuthExpiredError } from '@/utils/authState';
import {
  DictionaryIntegrityError,
  type DictionaryResult,
  validDictionary,
} from '@/utils/dictionaryState';
import { dictionaryDeniedCodes } from '@/utils/responseCodes';
import { sessionVersions } from '@/utils/versionSync';

/**
 * 获取所有用户 GET /api/users。
 * 从用户列表接口取得可用的用户记录。
 */
export async function queryUsers() {
  return request<API.CurrentUser[]>('/api/users');
}

/**
 * 获取登录用户的菜单树 GET /api/auth/fetchMenus。
 * 同步菜单树并记录响应所对应的版本。
 */
export async function fetchMenus(options?: Record<string, unknown>) {
  const versions = sessionVersions();
  const response = await request<{
    // 请求是否成功。
    success?: boolean;
    // 是否启用资源权限控制。
    resourcePermissionEnabled?: boolean;
    // 是否启用数据范围过滤。
    dataPermissionEnabled?: boolean;
    // 当前组件使用的数据。
    data?: unknown;
  }>('/api/auth/fetchMenus', {
    method: 'GET',
    ...(options || {}),
    getResponse: true,
  });

  // 只采纳有效且未取消的菜单版本。
  if (
    response.data?.success === true &&
    !(options?.signal as AbortSignal | undefined)?.aborted
  )
    versions.observe(response.headers, 'menus');
  return response.data;
}

/**
 * 获取全部字典 GET /api/auth/fetchDicts。
 * 结合本地快照校验标记决定是否采用新字典。
 */
export async function fetchDict(
  options?: Record<string, unknown>,
  etag?: string,
): Promise<DictionaryResult> {
  try {
    const versions = sessionVersions();
    const headers = {
      ...(options?.headers as Record<string, string> | undefined),
    };
    delete headers['If-None-Match'];

    // 已有快照时携带条件请求标记。
    if (etag) headers['If-None-Match'] = etag;
    const response = await request<{
      // 请求是否成功。
      success?: boolean;
      // 当前组件使用的数据。
      data?: unknown
    }>(
      '/api/auth/fetchDicts',
      {
        ...options,
        method: 'GET',
        headers,
        getResponse: true,
        skipErrorHandler: true,
        validateStatus: (status: number) => status === 200 || status === 304,
      },
    );

    // 缺失响应头时无法确认字典完整性。
    if (!response || !response.headers)
      throw new DictionaryIntegrityError('字典响应无效');
    const returnedEtag = response.headers.etag;

    // 仅接受符合字典约定的校验标记。
    if (
      typeof returnedEtag !== 'string' ||
      !/^W\/"dict-v1-[a-f0-9]{64}"$/.test(returnedEtag)
    )
      throw new DictionaryIntegrityError('字典版本无效');
    const active = !(options?.signal as AbortSignal | undefined)?.aborted;

    // 字典未变化时复用已有快照。
    if (response.status === 304) {
      // 仅在校验标记一致时确认本地版本。
      if (active && etag === returnedEtag)
        versions.observe(response.headers, 'dictionary');
      return { kind: 'unchanged', etag: returnedEtag };
    }

    // 拒绝异常响应和不完整的字典内容。
    if (
      response.status !== 200 ||
      response.data?.success !== true ||
      !validDictionary(response.data.data)
    )
      throw new DictionaryIntegrityError('字典结构无效');

    // 将有效字典版本登记到当前会话。
    if (active) versions.observe(response.headers, 'dictionary');
    return { kind: 'updated', data: response.data.data, etag: returnedEtag };
  } catch (error) {
    const status = (error as {
      // 接口原始响应。
      response?: {
      // 请求返回的状态码。
      status?: number
    }
    })?.response
      ?.status;
    const business = error as {
      // 显示名称。
      name?: string;
      // 当前操作的上下文。
      info?: {
      // 请求是否成功。
      success?: boolean
    }
    };

    // 将认证或访问异常交给上层专门处理。
    if (
      isAuthExpiredError(error) ||
      status === 403 ||
      dictionaryDeniedCodes.has(getErrorCode(error) ?? '') ||
      (business.name === 'BizError' &&
        business.info?.success === false &&
        (status == null || status < 500))
    ) {
      throw Object.assign(new DictionaryIntegrityError('字典快照不可用'), {
        code: getErrorCode(error),
        response: status ? { status } : undefined,
      });
    }
    throw error;
  }
}

/**
 * 通知列表 GET /api/notices。
 * 从通知接口读取当前可见消息。
 */
export async function queryNotices() {
  return request<{
    // 当前组件使用的数据。
    data: API.NoticeIconItem[]
  }>('/api/notices');
}

/**
 * 修改密码 POST /api/sys/account/repwd。
 * 将密码修改参数提交给服务端。
 */
export async function repwd(params: {
  // 修改前的登录密码。
  oldPassword?: string;
  // 修改后的登录密码。
  newPassword?: string;
  [k: string]: unknown;
}) {
  return request<{
    // 请求是否成功。
    success?: boolean;
    // 当前组件使用的数据。
    data?: unknown
  }>(
    '/api/sys/account/repwd',
    {
      method: 'POST',
      data: { ...params },
    },
  );
}
