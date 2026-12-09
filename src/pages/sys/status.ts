export type SysFrozen = 0 | 1 | 9999;
export type SysIntl = {
  // 国际化文案格式化方法。
  formatMessage: (
    descriptor: {
      // 记录标识。
      id: string;
      // 缺少翻译时使用的默认文案。
      defaultMessage?: string;
    },
    values?: Record<string, string | number>,
  ) => string;
};

/**
 * 规范冻结状态。
 * 识别锁定和只读值，其余按未锁定处理。
 */
export const normalizeFrozen = (value: unknown): SysFrozen => {
  // 优先保留内置只读状态。
  if (value === 9999 || value === '9999') return 9999;

  // 统一数字或文本形式的锁定值。
  if (value === 1 || value === '1') return 1;
  return 0;
};

/**
 * 获取系统管理文案。
 * 优先使用国际化消息，缺失时使用默认文本。
 */
export const sysText = (intl: SysIntl, id: string, defaultMessage: string) =>
  intl.formatMessage({ id, defaultMessage });

/**
 * 解释冻结状态。
 * 把只读、锁定和未锁定映射成对应文案。
 */
export const frozenText = (intl: SysIntl, value: unknown) => {
  const frozen = normalizeFrozen(value);

  // 只读状态使用独立文案。
  if (frozen === 9999) {
    return sysText(intl, 'pages.sys.status.readonly', '只读');
  }

  // 锁定状态显示对应的本地化提示。
  if (frozen === 1) {
    return sysText(intl, 'pages.sys.status.locked', '已锁定');
  }
  return sysText(intl, 'pages.sys.status.unlocked', '未锁定');
};
