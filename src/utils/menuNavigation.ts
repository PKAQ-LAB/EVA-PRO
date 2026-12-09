export interface MenuNavigationItem extends Record<string, unknown> {
  // 树节点的直接下级。
  children?: MenuNavigationItem[];
  // 模块包含的资源。
  resources?: string[];
}

export interface MenuNavigationTarget {
  // 模块对应的前端路径。
  path: string;
}

const noPermissionPath = '/exception/403';

const redirectOnlyRoutes = new Set(['/sys', '/log']);

const registeredMenuRoutes = new Set([
  '/sys',
  '/sys/account',
  '/sys/user',
  '/sys/organization',
  '/sys/role',
  '/sys/module',
  '/sys/dictionary',
  '/log',
  '/log/online',
  '/log/login',
  '/log/biz',
  '/log/error',
]);

const menuDisplayNames: Record<string, string> = {
  sys: '系统管理',
  'sys.account': '用户管理',
  'sys.user': '用户管理',
  'sys.organization': '组织管理',
  'sys.role': '角色管理',
  'sys.module': '模块管理',
  'sys.dictionary': '字典管理',
  log: '系统日志',
  'log.online': '在线用户',
  'log.biz': '业务日志',
  'log.error': '错误日志',
};

const menuRouteAliases: Record<string, string> = {
  sys: '/sys',
  'sys.account': '/sys/user',
  'sys.user': '/sys/user',
  'sys.organization': '/sys/organization',
  'sys.role': '/sys/role',
  'sys.module': '/sys/module',
  'sys.dictionary': '/sys/dictionary',
  log: '/log',
  'log.online': '/log/online',
  'log.biz': '/log/biz',
  'log.error': '/log/error',
};

/**
 * 规范菜单路由。
 * 统一路径格式，确保路由比较采用相同表示。
 */
function normalizeRoutePath(path?: unknown) {
  // 排除无效或不能直接导航的路径。
  if (typeof path !== 'string' || !path || path === '/user/login') {
    return undefined;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return registeredMenuRoutes.has(normalizedPath) ? normalizedPath : undefined;
}

/**
 * 收集候选菜单路径。
 * 按菜单可用字段提取路由候选项。
 */
function getMenuCandidates(item: MenuNavigationItem) {
  return [
    item.code,
    item.name,
    item.title,
    item.menuCode,
    item.moduleCode,
    item.permission,
    item.authority,
  ];
}

// 移除整个开发工具分组，避免后台遗留菜单继续提供访问入口。
/**
 * 识别已移除的开发菜单。
 * 在导航计算时排除废弃开发入口。
 */
function isRemovedDevMenu(item: MenuNavigationItem) {
  const hasDevPath = [
    item.routeurl,
    item.routeUrl,
    item.url,
    item.router,
    item.path,
  ].some(
    (value) => typeof value === 'string' && /^\/?dev(?:\/|$|[?#])/.test(value),
  );
  return (
    hasDevPath ||
    getMenuCandidates(item).some(
      (value) =>
        typeof value === 'string' && /^(?:menu\.)?dev(?:\.|$)/.test(value),
    )
  );
}

/**
 * 取得菜单显示名。
 * 从可用的名称字段中选择展示文本。
 */
export function getMenuDisplayName(item: MenuNavigationItem) {
  // 按候选顺序匹配菜单显示名。
  for (const identity of getMenuCandidates(item)) {
    // 只用文本标识查找菜单名称。
    if (typeof identity !== 'string') continue;

    // 直接命中时优先采用约定名称。
    if (menuDisplayNames[identity]) return menuDisplayNames[identity];

    // 兼容带国际化前缀的菜单编码。
    if (identity.startsWith('menu.') && menuDisplayNames[identity.slice(5)]) {
      return menuDisplayNames[identity.slice(5)];
    }
  }
  return typeof item.title === 'string'
    ? item.title
    : typeof item.name === 'string'
      ? item.name
      : undefined;
}

/**
 * 确定菜单路由。
 * 选取可用于页面导航的路径。
 */
export function getMenuPath(item: MenuNavigationItem) {
  // 已移除的开发入口不参与路由解析。
  if (isRemovedDevMenu(item)) return undefined;
  const explicitPath =
    normalizeRoutePath(item.routeurl) ||
    normalizeRoutePath(item.routeUrl) ||
    normalizeRoutePath(item.url) ||
    normalizeRoutePath(item.router) ||
    normalizeRoutePath(item.path);

  // 优先使用后台明确提供的路径。
  if (explicitPath) return explicitPath;

  // 按菜单候选标识查找兼容路由。
  for (const identity of getMenuCandidates(item)) {
    // 跳过非文本形式的路由别名。
    if (typeof identity !== 'string') continue;

    // 按原始标识匹配路由别名。
    if (menuRouteAliases[identity]) return menuRouteAliases[identity];

    // 去除国际化前缀后再次匹配路由。
    if (identity.startsWith('menu.') && menuRouteAliases[identity.slice(5)]) {
      return menuRouteAliases[identity.slice(5)];
    }
  }
  return undefined;
}

/**
 * 提取菜单树。
 * 从返回结构中取得可用于导航的菜单集合。
 */
export function extractMenus(data: unknown): MenuNavigationItem[] {
  // 直接接受数组形式的菜单树。
  if (Array.isArray(data)) return data as MenuNavigationItem[];
  const payload = (data || {}) as Record<string, unknown>;
  const candidates = [
    payload.menus,
    payload.menu,
    payload.routes,
    payload.modules,
    payload.resources,
  ];
  return (candidates.find(Array.isArray) as MenuNavigationItem[]) || [];
}

/**
 * 整理菜单路径。
 * 递归处理菜单层级以生成可用的导航路径。
 */
export function normalizeMenuPaths(menus: MenuNavigationItem[]): unknown[] {
  return menus
    .flatMap((item) => {
      // 过滤已废弃的开发菜单。
      if (isRemovedDevMenu(item)) return [];
      const { children: originalChildren, ...itemWithoutChildren } = item;
      const normalizedPath = getMenuPath(item);
      const displayName = getMenuDisplayName(item);
      const children = Array.isArray(originalChildren)
        ? normalizeMenuPaths(originalChildren)
        : undefined;

      // 下级全部被过滤后移除空目录。
      if (originalChildren?.length && !children?.length) return [];
      return [
        {
          ...itemWithoutChildren,
          ...(displayName ? { name: displayName } : {}),
          ...(normalizedPath
            ? { key: normalizedPath, path: normalizedPath }
            : {}),
          ...(children?.length ? { children } : {}),
        },
      ];
    })
    .filter((item) => {
      const hasChildren =
        Array.isArray(item.children) && item.children.length > 0;
      return (
        (typeof item.path === 'string' &&
          registeredMenuRoutes.has(item.path) &&
          !redirectOnlyRoutes.has(item.path)) ||
        hasChildren
      );
    });
}

/**
 * 查找首个可访问页面。
 * 按菜单顺序向下寻找具有有效路由的叶子节点。
 */
function findFirstAccessibleLeafPath(
  items: MenuNavigationItem[],
): string | undefined {
  // 按后端顺序查找首个可用页面。
  for (const item of items) {
    // 登录落点跳过已移除的开发菜单。
    if (isRemovedDevMenu(item)) continue;

    // 目录节点优先查找下级页面。
    if (Array.isArray(item.children) && item.children.length > 0) {
      const descendantPath = findFirstAccessibleLeafPath(item.children);

      // 一旦找到有效叶子就结束搜索。
      if (descendantPath) return descendantPath;
      continue;
    }
    const path = getMenuPath(item);

    // 跳转占位路由不能作为实际首页。
    if (path && !redirectOnlyRoutes.has(path)) return path;
  }
  return undefined;
}

/**
 * 计算登录后的导航目标。
 * 根据可见菜单决定初始页面与展开路径。
 */
export function resolveMenuNavigation(
  menus: MenuNavigationItem[],
): MenuNavigationTarget {
  return { path: findFirstAccessibleLeafPath(menus) || noPermissionPath };
}
