/**
 * 识别普通对象。
 * 通过对象类型标签判断能否按字段递归清理。
 */
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Object.prototype.toString.call(value) === '[object Object]';

/**
 * 识别需要原样传输的值。
 * 跳过不应作为普通表单字段处理的数据类型。
 */
const shouldKeepAsIs = (value: unknown) =>
  value instanceof Date ||
  (typeof FormData !== 'undefined' && value instanceof FormData) ||
  (typeof Blob !== 'undefined' && value instanceof Blob) ||
  (typeof File !== 'undefined' && value instanceof File);

/**
 * 清理请求参数。
 * 逐层处理文本首尾空白并保留特殊对象。
 */
export function trimRequestPayload<T>(payload: T): T {
  // 文本字段只去除首尾空白。
  if (typeof payload === 'string') return payload.trim() as T;

  // 空值和特殊对象保持原样。
  if (payload == null || shouldKeepAsIs(payload)) return payload;

  // 逐项清理数组中的请求参数。
  if (Array.isArray(payload)) {
    return payload.map((item) => trimRequestPayload(item)) as T;
  }

  // 仅递归处理普通对象的字段。
  if (!isPlainObject(payload)) return payload;

  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [
      key,
      trimRequestPayload(value),
    ]),
  ) as T;
}
