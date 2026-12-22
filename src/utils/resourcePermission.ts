export type ResourcePermissionUser = API.CurrentUser & {
  // 认证响应中由服务端核验的角色编码。
  authorities?: string[];
  // 当前身份可访问的菜单。
  menus?: unknown;
  // 是否启用资源权限控制。
  resourcePermissionEnabled?: boolean;
  // 是否启用数据范围过滤。
  dataPermissionEnabled?: boolean;
};

export type CanAction = (menuIdentifier: string, key: string) => boolean;

/**
 * 只信任成功认证响应的外层布尔值，禁止从缓存身份回填开关。
 * 校验服务端返回的资源控制标记。
 */
export function resourcePermissionFromResponse(response: {
  // 请求是否成功。
  success?: boolean;
  // 当前状态标记。
  status?: string;
  // 是否启用资源权限控制。
  resourcePermissionEnabled?: unknown;
}): boolean | undefined {
  return response.success !== false &&
    (response.success === true || response.status === 'ok') &&
    typeof response.resourcePermissionEnabled === 'boolean'
    ? response.resourcePermissionEnabled
    : undefined;
}

/**
 * 遍历可见菜单。
 * 逐层访问菜单树以匹配资源所属模块。
 */
function visitMenus(
  menus: unknown,
  visit: (menu: Record<string, unknown>) => void,
) {
  const seen = new Set<object>();

  /**
   * 查找下级菜单。
   * 沿子菜单继续检查目标模块。
   */
  const walk = (nodes: unknown) => {
    // 忽略不是数组的菜单集合。
    if (!Array.isArray(nodes)) return;

    // 遍历当前层级可见的菜单节点。
    for (const node of nodes) {
      // 避免处理非法节点和循环引用。
      if (!node || typeof node !== 'object' || seen.has(node)) continue;
      seen.add(node);
      visit(node);
      walk(node.children);
    }
  };
  walk(menus);
}

/**
 * 规范资源路由。
 * 使菜单路径与页面标识采用一致的比较方式。
 */
const canonicalRoute = (route: string) =>
  route === '/sys/user' ? '/sys/account' : route;

/**
 * 页面路由只在唯一精确匹配时解析到稳定菜单 ID。
 * 通过菜单路径或标识定位动作所属的菜单。
 */
export function resolveMenuId(
  user: ResourcePermissionUser | undefined,
  route: string,
) {
  const matches: string[] = [];
  visitMenus(user?.menus, (menu) => {
    const path = typeof menu.routeUrl === 'string' ? menu.routeUrl : undefined;

    // 收集规范化路由完全相同的菜单标识。
    if (
      path &&
      canonicalRoute(path) === canonicalRoute(route) &&
      typeof menu.id === 'string' &&
      menu.id.trim()
    )
      matches.push(menu.id);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * 只按指定菜单的显式动作 key 判断，HTTP 元数据不参与按钮授权。
 * 在当前菜单的资源集合中检查对应动作键。
 */
export function canActionResource(
  user: ResourcePermissionUser | undefined,
  menuIdentifier: string,
  key: string,
): boolean {
  // 缺失用户或动作键格式非法时默认拒绝。
  if (!user || !/^[a-z][A-Za-z0-9_]{0,63}$/.test(key)) return false;
  const id = menuIdentifier.startsWith('/')
    ? resolveMenuId(user, menuIdentifier)
    : menuIdentifier;

  // 无法确定所属菜单时不显示动作。
  if (!id) return false;
  const matches: Record<string, unknown>[] = [];
  visitMenus(user.menus, (menu) => {
    // 只收集与目标标识相符的菜单。
    if (menu.id === id) matches.push(menu);
  });

  // 菜单缺失或存在歧义时不授予操作。
  if (matches.length !== 1) return false;

  // 明确关闭资源控制后才跳过动作校验。
  if (user.resourcePermissionEnabled === false) return true;

  // 开关缺失或异常时默认拒绝。
  if (user.resourcePermissionEnabled !== true) return false;
  const resources = matches[0].resources;
  return (
    Array.isArray(resources) &&
    resources.every((value) => typeof value === 'string') &&
    resources.includes(key)
  );
}
