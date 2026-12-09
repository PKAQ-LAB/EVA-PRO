const numberFormatter = new Intl.NumberFormat('en-US');

/**
 * 按千位分隔格式化数字。
 * 无法转换为有限数值时返回空文本。
 * Format a number with thousand separators.
 * Replaces numeral(val).format('0,0')
 */
export const formatNumber = (val: number | string): string => {
  const parsed = Number(val);
  return Number.isFinite(parsed) ? numberFormatter.format(parsed) : '';
};

/**
 * 显示人民币金额。
 * 在带千位分隔的数值前加上人民币符号。
 * Format a number as yuan currency string.
 * Replaces `¥ ${numeral(val).format('0,0')}`
 */
export const formatYuan = (val: number | string) => `¥ ${formatNumber(val)}`;
