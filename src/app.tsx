import { LinkOutlined, UserOutlined } from '@ant-design/icons';
import type { Settings as LayoutSettings } from '@ant-design/pro-components';
import { SettingDrawer } from '@ant-design/pro-components';
import type {
  RequestConfig,
  RunTimeLayoutConfig,
  RuntimeAntdConfig,
} from '@umijs/max';
import { history, Link } from '@umijs/max';
import { ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import React from 'react';

// Initialize dayjs plugins globally
dayjs.extend(relativeTime);

import IconMap from '@/appicon';
import {
  AvatarDropdown,
  ErrorBoundary,
  Footer,
  FullscreenToggle,
  LangDropdown,
  OfflineBanner,
} from '@/components';
import AuthBootstrapStatus from '@/components/AuthBootstrapStatus';
import CubeLoading from '@/components/CubeLoading';
import DictionarySync from '@/components/DictionarySync';
import {
  type AuthLoginResult,
  fetchSession,
  finishPendingLogout,
} from '@/services/auth';
import { fetchDict, fetchMenus } from '@/services/user';
import {
  assertSession,
  consumeLoginRedirect,
  isAuthExpiredError,
  logoutPending,
  redirectToLogin,
  sessionVersion,
  sessionVersionKey,
} from '@/utils/authState';
import { loopMenuItem } from '@/utils/DataHelper';
import { dataPermissionFromResponse } from '@/utils/dataPermission';
import {
  beginDictionarySession,
  type DictionaryState,
  dictionaryFields,
  dictionaryGeneration,
} from '@/utils/dictionaryState';
import {
  extractMenus,
  type MenuNavigationItem,
  normalizeMenuPaths,
} from '@/utils/menuNavigation';
import {
  type ResourcePermissionUser,
  resourcePermissionFromResponse,
} from '@/utils/resourcePermission';
import { printANSI } from '@/utils/screenlog';
import { watchSessionActivity } from '@/utils/tokenRefresh';
import defaultSettings from '../config/defaultSettings';
import { errorConfig } from './requestErrorConfig';

/**
 * 统一页面加载指示器。
 * 保留其他界面配置，只替换等待数据时的动画。
 */
export const antd: RuntimeAntdConfig = (memo) => ({
  ...memo,
  spin: { ...memo.spin, indicator: <CubeLoading /> },
});

// 启动时打印 ASCII 欢迎语 (TASK-11)
printANSI();

const isDev = process.env.NODE_ENV === 'development';
const showDevelopmentLinks = isDev && process.env.UMI_ENV === 'dev';
const loginMenuCacheKey = 'eva_login_menus';
const menuSnapshotKeys = new WeakMap<API.CurrentUser, string>();
const menuCacheScope = `${Date.now()}-${Math.random()}`;
let menuSnapshotSequence = 0;

/**
 * 区分不同登录身份的菜单缓存。
 * 同一用户快照复用键值，切换用户或刷新权限后重新生成。
 */
function getMenuSnapshotKey(currentUser?: API.CurrentUser) {
  // 未登录时不复用任何用户的菜单。
  if (!currentUser) return 'signed-out';
  let key = menuSnapshotKeys.get(currentUser);

  // 首次出现的身份快照需要独立的菜单缓存键。
  if (!key) {
    // 仅作本地菜单缓存版本，不包含身份/菜单内容，也不是认证凭据。
    key = `${menuCacheScope}-${++menuSnapshotSequence}`;
    menuSnapshotKeys.set(currentUser, key);
  }
  return key;
}

/**
 * 识别当前页面的菜单路径。
 * 优先读取地址栏的哈希路由，忽略查询参数。
 */
function getCurrentRoutePath() {
  // 服务端渲染期间使用路由记录。
  if (typeof window === 'undefined') return history.location.pathname;
  const hashPath = window.location.hash.replace(/^#/, '').split('?')[0];
  return hashPath || history.location.pathname;
}

/**
 * 整理登录用户和可见菜单。
 * 将服务端验证的身份、菜单树及两项权限开关放入同一份页面状态。
 */
function normalizeCurrentUser(
  menuData: unknown,
  user?: Record<string, unknown>,
  resourcePermissionEnabled?: boolean,
  dataPermissionEnabled?: boolean,
): ResourcePermissionUser | undefined {
  // 没有身份资料时拒绝拼装登录用户。
  if (!user) return undefined;
  return {
    ...user,
    name: user.name ?? user.nickName ?? user.account ?? user.username ?? '用户',
    menus: extractMenus(menuData),
    resourcePermissionEnabled,
    dataPermissionEnabled,
  } as ResourcePermissionUser;
}

/**
 * 获取顶栏显示名。
 * 姓名缺失时依次使用昵称、账号或通用称谓。
 */
function getCurrentUserDisplayName(currentUser?: API.CurrentUser) {
  const user = (currentUser || {}) as API.CurrentUser & {
    // 用户未设置真实姓名时显示的昵称。
    nickName?: string;
    // 登录账号。
    account?: string;
    // 兼容旧版资料的用户名。
    username?: string;
  };
  return user.name || user.nickName || user.account || user.username || '用户';
}

/**
 * 启动时恢复当前用户的工作区。
 * 先处理未完成的退出，再读取身份、菜单和字典；失效会话回到登录页。
 * @see https://umijs.org/docs/api/runtime-config#getinitialstate
 * */
export async function getInitialState(): Promise<
  DictionaryState & {
    // 工作区布局偏好。
    settings?: Partial<LayoutSettings>;
    // 经过服务端验证的当前身份。
    currentUser?: ResourcePermissionUser;
    // 当前登录周期的字典快照。
    dict?: Record<string, unknown>;
    // 首次身份校验是否仍在执行。
    loading?: boolean;
    // 按当前凭据重新读取用户资料的入口。
    fetchUserInfo?: () => Promise<ResourcePermissionUser | undefined>;
    // 主动更新当前字典快照的入口。
    fetchDict?: () => Promise<Record<string, unknown> | undefined>;
    // 是否打开布局设置面板。
    settingDrawerOpen?: boolean;
  }
> {
  // 逐项清除旧版脚本保存的身份数据。
  for (const key of [
    'eva_access_token',
    'eva_refresh_token',
    'eva_current_user',
  ])
    window.sessionStorage.removeItem(key);
  const epoch = beginDictionarySession();
  let snapshot: Awaited<ReturnType<typeof fetchDict>> | undefined;

  /**
   * 恢复页面登录身份。
   * 读取菜单前后核对会话版本，防止混入其他账号的数据。
   */
  const readMenus = async (session: AuthLoginResult, version: string) => {
    assertSession(version);
    window.sessionStorage.removeItem(loginMenuCacheKey);
    const msg = await fetchMenus({
      skipErrorHandler: true,
    });
    assertSession(version);
    const user = normalizeCurrentUser(
      msg.data,
      session.data?.user_info,
      resourcePermissionFromResponse(session) ??
        resourcePermissionFromResponse(msg),
      dataPermissionFromResponse(session) ?? dataPermissionFromResponse(msg),
    );

    // 缺少用户信息时终止启动。
    if (!user) throw new Error('登录状态初始化响应无效');
    return user;
  };
  /**
   * 重新读取当前用户。
   * 主动刷新时保留完整的会话复核流程，不沿用首屏匿名判断。
   */
  const fetchUserInfo = async () => {
    const version = sessionVersion();
    return readMenus(await fetchSession(), version);
  };
  /**
   * 读取首屏字典。
   * 仅接受当前登录周期的完整快照，明确失效时终止身份初始化。
   * 加载全量字典：登录后非登录页时会预加载，挂在 initialState.dict
   * 上供下游业务使用。建议字典字段较多时改用 React Query 长缓存。
   */
  const initDict = async (
    failOnUnauthorized = false,
  ): Promise<Record<string, unknown> | undefined> => {
    // 账号已切换时不再请求旧字典。
    if (epoch !== dictionaryGeneration()) return undefined;
    try {
      const res = await fetchDict({ skipErrorHandler: true });

      // 忽略账号切换前发出的字典请求。
      if (epoch !== dictionaryGeneration()) return undefined;

      // 首次加载必须得到完整数据。
      if (res.kind !== 'updated') throw new Error('初始化字典不能复用空快照');
      snapshot = res;
      return res.data;
    } catch (error) {
      // 仅对明确失效的身份跳转登录。
      if (isAuthExpiredError(error)) {
        // 启动阶段统一由外层处理，避免并行请求结束后重复跳转。
        if (failOnUnauthorized) throw error;
        redirectToLogin();
      }
      return undefined;
    }
  };
  const { location } = history;
  const publicState = {
    fetchUserInfo,
    fetchDict: initDict,
    settings: defaultSettings as Partial<LayoutSettings>,
    settingDrawerOpen: false,
  };
  // 启动时由服务端验证登录态，菜单缓存不能替代验证。
  // 优先完成上次退出，避免恢复已注销账号。
  if (logoutPending()) {
    void finishPendingLogout().catch(() => {});
    redirectToLogin();
  } else if (
    !consumeLoginRedirect(location.pathname) &&
    !['/user/register', '/user/register-result'].includes(location.pathname)
  ) {
    const version = sessionVersion();
    try {
      const session = await fetchSession('startup');
      assertSession(version);

      // 首次匿名访问直接切换路由，无需清空已登录页面或整页刷新。
      if (!session) {
        // 登录页本身无需跳转，其他入口保留完整回跳路径。
        if (location.pathname !== '/user/login') {
          const target = location.pathname + location.search + location.hash;
          history.replace(`/user/login?redirect=${encodeURIComponent(target)}`);
        }
        return publicState;
      }
      const [currentUser, dict] = await Promise.all([
        readMenus(session, version),
        initDict(true),
      ]);

      // 切换账号后只返回公共布局信息。
      if (version !== sessionVersion() || epoch !== dictionaryGeneration())
        return publicState;
      return {
        ...publicState,
        currentUser,
        dict,
        ...dictionaryFields(currentUser, epoch, snapshot),
      };
    } catch (error) {
      assertSession(version);
      // 网络错误交由启动错误页处理。
      if (!isAuthExpiredError(error)) throw error;
      redirectToLogin();
    }
  }
  return publicState;
}

// ProLayout 支持的api https://procomponents.ant.design/components/layout
/**
 * 组织登录后的页面布局。
 * 根据当前身份生成菜单和操作区，初始化结束前不展示业务页面。
 */
export const layout: RunTimeLayoutConfig = ({
  initialState,
  setInitialState,
}) => {
  const currentRoutePath = getCurrentRoutePath();
  const currentMenus = (
    initialState?.currentUser as
      | (API.CurrentUser & { menus?: MenuNavigationItem[] })
      | undefined
  )?.menus;
  return {
    location: {
      ...history.location,
      pathname: currentRoutePath,
    },
    // 登录跳转到子模块后，ProComponents 会按当前路径生成 matchMenuKeys 并自动展开父级；
    // 不传 openKeys，保留菜单折叠状态为非受控，允许用户手动折叠。
    selectedKeys: [currentRoutePath],

    /**
     * 整理可见菜单。
     * 先移除重复的示例入口，再按登录状态决定是否添加。
     */
    menuDataRender: (menuData) => {
      const businessMenus = menuData.filter(
        (item) => item.path !== '/examples/tanstack',
      );

      // 未登录时不展示额外的示例入口。
      if (!initialState?.currentUser) return businessMenus;
      return [
        ...businessMenus,
        {
          key: '/examples/tanstack',
          path: '/examples/tanstack',
          name: 'TanStack 示例',
        },
      ];
    },

    /**
     * 设置菜单点击行为。
     * 有路由的项目允许导航，分组标题只负责展开和收起。
     */
    menuItemRender: (item, dom) => {
      // 只为可导航菜单生成链接。
      if (item.path) {
        return (
          <Link to={item.path} prefetch>
            {dom}
          </Link>
        );
      }
      return dom;
    },
    /**
     * 远程菜单：从后端 /api/auth/fetchMenus 拉取菜单树，
     * 用 loopMenuItem 将字符串图标名映射成对应的 React 节点。
     * 后端不可达时落空菜单（不会影响 layout 渲染）。
     */
    menu: {
      locale: false,
      params: { snapshot: getMenuSnapshotKey(initialState?.currentUser) },

      /**
       * 读取侧栏可用菜单。
       * 优先使用当前身份的菜单快照，缺失时才请求后台。
       */
      request: async () => {
        try {
          // 未登录时不请求业务菜单。
          if (!initialState?.currentUser) return [];

          // 已有菜单快照时避免重复请求。
          if (Array.isArray(currentMenus)) {
            return loopMenuItem(
              normalizeMenuPaths(currentMenus) as never[],
              IconMap,
            ) as never[];
          }
          const res = await fetchMenus({ skipErrorHandler: true });
          return loopMenuItem(
            normalizeMenuPaths(extractMenus(res?.data)) as never[],
            IconMap,
          ) as never[];
        } catch (error) {
          // 仅在身份失效时返回登录页。
          if (isAuthExpiredError(error)) {
            redirectToLogin();
          }
          return [];
        }
      },
    },

    /**
     * 生成顶栏操作区。
     * 集中展示全屏和语言等与业务菜单无关的操作。
     */
    actionsRender: () => [
      <FullscreenToggle key="fullscreen" />,
      <LangDropdown key="lang" />,
    ],
    avatarProps: {
      icon: <UserOutlined />,
      title: getCurrentUserDisplayName(initialState?.currentUser),

      /**
       * 展示账号操作入口。
       * 把用户头像作为账号菜单的触发区域。
       */
      render: (_, avatarChildren) => (
        <AvatarDropdown>{avatarChildren}</AvatarDropdown>
      ),
    },
    // waterMarkProps: {
    //   content: initialState?.currentUser?.name,
    // },
    footerRender: false,
    bgLayoutImgList: [
      {
        src: 'https://mdn.alipayobjects.com/yuyan_qk0oxh/afts/img/D2LWSqNny4sAAAAAAAAAAAAAFl94AQBr',
        left: 85,
        bottom: 100,
        height: '303px',
      },
      {
        src: 'https://mdn.alipayobjects.com/yuyan_qk0oxh/afts/img/C2TWRpJpiC0AAAAAAAAAAAAAFl94AQBr',
        bottom: -68,
        right: -45,
        height: '303px',
      },
      {
        src: 'https://mdn.alipayobjects.com/yuyan_qk0oxh/afts/img/F6vSTbj8KpYAAAAAAAAAAAAAFl94AQBr',
        bottom: 0,
        left: 0,
        width: '331px',
      },
    ],
    links: showDevelopmentLinks
      ? [
          <Link key="openapi" to="/umi/plugin/openapi" target="_blank">
            <LinkOutlined />
            <span>OpenAPI 文档</span>
          </Link>,
        ]
      : [],
    // Replace ProLayout's default ErrorBoundary with our offline-aware version,
    // so chunk load errors show friendly messages instead of "Something went wrong."
    ErrorBoundary,
    menuHeaderRender: undefined,
    // 自定义 403 页面
    // unAccessible: <div>unAccessible</div>,
    // 增加一个 loading 的状态
    /**
     * 安排业务页面与全局组件。
     * 在身份恢复完成后挂载字典同步和页面内容。
     */
    childrenRender: (children) => {
      // 身份确认前不能挂载受保护内容。
      if (initialState?.loading || !initialState?.currentUser)
        return <AuthBootstrapStatus />;
      return (
        <>
          <ActiveSession />
          <DictionarySync />
          <ConfigProvider
            variant={
              initialState?.settings?.navTheme === 'realDark'
                ? 'filled'
                : 'outlined'
            }
          >
            <div
              className={
                initialState?.settings?.navTheme === 'realDark'
                  ? 'eva-workspace eva-theme-dark'
                  : 'eva-workspace'
              }
            >
              <div className="eva-workspace-page">{children}</div>
              <Footer />
            </div>
          </ConfigProvider>
          <SettingDrawer
            disableUrlParams
            enableDarkTheme
            collapse={initialState?.settingDrawerOpen}
            onCollapseChange={(open) => {
              setInitialState((s) => ({
                ...s,
                settingDrawerOpen: open,
              }));
            }}
            settings={initialState?.settings}
            onSettingChange={(settings) => {
              setInitialState((s) => ({
                ...s,
                settings,
              }));
            }}
          />
        </>
      );
    },
    ...initialState?.settings,
  };
};

/**
 * 注册应用统一请求策略。
 * 业务请求共用身份校验、错误处理和版本同步逻辑。
 * @name request 配置，可以配置错误处理
 * 它基于 axios 提供了一套统一的网络请求和错误处理方案。
 * @doc https://umijs.org/docs/max/request#配置
 */
export const request: RequestConfig = {
  ...errorConfig,
};

/**
 * 跟踪已登录页面的用户活动。
 * 进入工作区才监听交互，离开时卸载监听。
 */
function ActiveSession() {
  React.useEffect(watchSessionActivity, []);
  return null;
}

/**
 * 同步浏览器中不同标签页的登录状态。
 * 账号变化时刷新页面，恢复联网或焦点时处理上次未完成的退出。
 */
function SessionEvents() {
  React.useEffect(() => {
    /**
     * 接收其他标签页的登录变化。
     * 只响应当前应用的会话版本键。
     */
    const changed = (event: StorageEvent) => {
      // 其他标签页切换账号后重新初始化权限。
      if (event.key === sessionVersionKey) window.location.reload();
    };

    /**
     * 补办未完成的退出。
     * 恢复连接或重新使用页面时检查待办，不主动延长登录。
     */
    const online = () => {
      // 恢复连接时只处理尚未完成的退出。
      if (logoutPending()) void finishPendingLogout().catch(() => {});
    };
    window.addEventListener('storage', changed);
    window.addEventListener('online', online);
    window.addEventListener('focus', online);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('online', online);
      window.removeEventListener('focus', online);
    };
  }, []);
  return null;
}

/**
 * 挂载应用级状态监听。
 * 让登录页和业务页都能响应跨标签页的身份变化。
 */
export function rootContainer(container: React.ReactNode) {
  return (
    <>
      <SessionEvents />
      <OfflineBanner />
      <ErrorBoundary>{container}</ErrorBoundary>
    </>
  );
}
