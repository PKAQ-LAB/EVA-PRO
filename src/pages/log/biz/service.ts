import APIS from '@/apis';
import http from '@/utils/http';
import { normalizePageData, normalizePageParams } from '../../sys/adapter';

export interface BizLogItem {
  // 业务日志标识。
  id: string;
  // 业务操作发生时间。
  operateDatetime?: string;
  // 业务操作类型编码。
  operateType?: string;
  // 执行操作的用户。
  operator?: string;
  // 记录描述。
  description?: string;
}

export interface BizLogListResponse {
  // 业务日志接口返回的数据。
  data?: BizLogItem[];
  // 符合查询条件的总条数。
  total?: number;
  // 请求是否成功。
  success?: boolean;
}

/**
 * 分页查询业务日志。
 * 把操作人、类型等筛选条件传给列表接口。
 */
export const queryBizLogs = (params: Record<string, unknown>) =>
  http
    .list<{
      // 业务日志接口返回的数据。
      data?: unknown;
      // 请求是否成功。
      success?: boolean;
    }>(APIS.BIZLOG_LIST, normalizePageParams(params))
    .then((res): BizLogListResponse => {
      const page = normalizePageData<BizLogItem>(res.data);
      return { ...res, data: page.list, total: Number(page.total) };
    });

/**
 * 读取业务日志详情。
 * 按日志标识获取单次操作的完整信息。
 */
export const getBizLog = (id: string) =>
  http.get<{
    // 业务日志接口返回的数据。
    data?: BizLogItem;
    // 请求是否成功。
    success?: boolean;
  }>(APIS.BIZLOG_GET, id);
