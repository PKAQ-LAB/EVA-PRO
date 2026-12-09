import { history } from '@umijs/max';
import { parse } from 'qs';
import { outLogin } from '@/services/auth';

/* eslint no-useless-escape:0 import/prefer-default-export:0 */
const reg =
  /(((^https?:(?:\/\/)?)(?:[-;:&=+$,\w]+@)?[A-Za-z0-9.-]+(?::\d+)?|(?:www.|[-;:&=+$,\w]+@)[A-Za-z0-9.-]+)((?:\/[+~%/.\w-_]*)?\??(?:[-+=&;%@.\w_]*)#?(?:[\w]*))?)$/;

/**
 * 识别外部地址。
 * 按地址格式判断路径是否可用作外链。
 */
export const isUrl = (path: string): boolean => reg.test(path);

/**
 * 识别开发环境。
 * 根据构建时的环境标记决定是否展示开发内容。
 */
export const isAntDesignProOrDev = (): boolean => {
  return process.env.NODE_ENV === 'development';
};

/**
 * 解析页面查询参数。
 * 从当前地址提取查询字段。
 */
export const getPageQuery = () => {
  const { href } = window.location;
  const qsIndex = href.indexOf('?');
  const sharpIndex = href.indexOf('#');

  // 存在查询分隔符时才解析参数。
  if (qsIndex !== -1) {
    // 区分哈希路由内部参数和页面参数。
    if (qsIndex > sharpIndex) {
      return parse(href.split('?')[1]);
    }
    return parse(href.slice(qsIndex + 1, sharpIndex));
  }

  return {};
};

/**
 * 获取非 undefined 字符串，避免拼接 URL 时出现 "/undefined"。
 * 避免将未定义值直接拼入请求地址。
 */
export function getNoUndefinedString(obj: string | undefined | null): string {
  return obj ?? '';
}

/**
 * 退出登录：撤销服务端会话，并跳转到登录页。
 * 结束会话后处理本地登录状态和页面跳转。
 */
export const loginOut = async () => {
  void outLogin().catch(() => {});
  const { redirect } = getPageQuery();

  // 避免在登录页或已有跳转参数时重复跳转。
  if (window.location.pathname !== '/user/login' && !redirect) {
    history.replace({ pathname: '/user/login' });
  }
};
