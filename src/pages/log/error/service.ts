import APIS from '@/apis';
import http from '@/utils/http';
import { normalizePageData, normalizePageParams } from '../../sys/adapter';

export interface ErrorLogItem {
  // 错误日志标识。
  id: string;
  // 发生异常的类名。
  className?: string;
  // 异常描述。
  exDesc?: string;
  // 请求来源地址。
  ip?: string;
  // 请求方式。
  method?: string;
  // 请求参数。
  params?: string;
  // 请求发生时间。
  requestTime?: string;
  // 请求耗时。
  spendTime?: string | number;
}

export interface ErrorLogListResponse {
  // 错误日志接口返回的数据。
  data?: ErrorLogItem[];
  // 符合查询条件的总条数。
  total?: number;
  // 请求是否成功。
  success?: boolean;
}

/**
 * 分页查询错误日志。
 * 按查询条件和页码请求异常记录。
 */
export const queryErrorLogs = (params: Record<string, unknown>) => {
  const { pageSize, ...query } = normalizePageParams(params) ?? {};
  return http
    .list<{
      // 错误日志接口返回的数据。
      data?: unknown;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.ERROR_LIST, {
      ...query,
      pageCount: params.pageCount ?? pageSize,
    })
    .then((res): ErrorLogListResponse => {
      const page = normalizePageData<ErrorLogItem>(res.data);
      return { ...res, data: page.list, total: Number(page.total) };
    });
};

/**
 * 读取错误详情。
 * 按记录标识请求对应的异常信息。
 */
export const getErrorLog = (id: string) =>
  http.get<{
    // 错误日志接口返回的数据。
    data?: ErrorLogItem;
    // 请求是否成功。
    success?: boolean;
  }>(APIS.ERROR_GET, id);
