/**
 * 数据权限能力只接受成功认证响应的外层布尔值。
 * 校验响应中的开关值后再交给角色配置使用。
 */
export function dataPermissionFromResponse(response: {
  // 请求是否成功。
  success?: boolean;
  // 当前状态标记。
  status?: string;
  // 是否启用数据范围过滤。
  dataPermissionEnabled?: unknown;
}): boolean | undefined {
  return response.success !== false &&
    (response.success === true || response.status === 'ok') &&
    typeof response.dataPermissionEnabled === 'boolean'
    ? response.dataPermissionEnabled
    : undefined;
}
