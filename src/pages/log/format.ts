import dayjs from 'dayjs';

// 数字字符串是毫秒时间戳，不能交给 dayjs 按年月日字符串解析。
/**
 * 格式化日志时间。
 * 统一列表和详情的时间显示精度。
 */
export function formatLogTime(value?: string | number | null): string {
  // 没有记录时间时显示占位符。
  if (value === null || value === undefined || value === '') return '—';
  const input =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  const date = dayjs(input);
  return date.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : '—';
}
