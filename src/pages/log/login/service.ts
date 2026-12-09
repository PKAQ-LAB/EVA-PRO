import APIS from '@/apis';
import http from '@/utils/http';
import { normalizePageData, normalizePageParams } from '../../sys/adapter';
import type { LoginLogItem, LoginLogQuery } from './data.d';

/**
 * 分页查询登录日志。
 * 将当前账号、姓名和时间等条件发送到日志接口。
 */
export const queryLoginLogs = (params: LoginLogQuery) =>
  http
    .list<{
      // 请求是否成功。
      success?: boolean;
      // 登录日志接口返回的数据。
      data?: unknown;
    }>(APIS.LOGINLOG_LIST, normalizePageParams({ ...params }))
    .then((res) => {
      const page = normalizePageData<LoginLogItem>(res.data);
      return { ...res, data: page.list, total: Number(page.total) };
    });

/**
 * 获取登录日志详情。
 * 以日志记录标识读取该次登录的快照。
 */
export const getLoginLog = (id: string) =>
  http.get<{
    // 请求是否成功。
    success?: boolean;
    // 登录日志接口返回的数据。
    data?: LoginLogItem;
  }>(APIS.LOGINLOG_GET, id);
