import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { waitTime, defaultUser } from './utils';

const { ANT_DESIGN_PRO_ONLY_DO_NOT_USE_IN_YOUR_PRODUCTION } = process.env;

/**
 * 当前用户的权限，如果为空代表没登录
 * current user access， if is '', user need login
 * 如果是 pro 的预览，默认是有权限的
 */
let access = ANT_DESIGN_PRO_ONLY_DO_NOT_USE_IN_YOUR_PRODUCTION === 'site' ? 'admin' : '';

/**
 * 获取演示页当前角色。
 * 供开发数据接口决定返回哪组模拟权限。
 */
const getAccess = () => {
  return access;
};

const sessions = new Map<string, {account: string; refresh: string; expires: number}>();
const refreshKeys = new Map<string, string>();
const cookieName = 'eva_dev_access';
const refreshName = 'eva_dev_refresh';
const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, path: '/api' };

/**
 * 获取请求携带的开发凭据。
 * 从 Cookie 中提取本地模拟服务需要的标识。
 */
const sessionKey = (req: Request, name = cookieName) => req.headers.cookie?.split(';').map((v) => v.trim())
  .find((v) => v.startsWith(name + '='))?.slice(name.length + 1) || '';

/**
 * 使开发环境旧凭据失效。
 * 同时清理访问凭据和对应的刷新索引。
 */
function revoke(req: Request) {
  const key = refreshKeys.get(sessionKey(req, refreshName)) ?? sessionKey(req);
  const session = sessions.get(key);

  // 删除上一组凭据对应的刷新索引。
  if (session) refreshKeys.delete(session.refresh);
  sessions.delete(key);
}

/**
 * 为开发登录签发一组模拟凭据。
 * 移除旧记录，并将新凭据写入仅由浏览器发送的 Cookie。
 */
function issue(req: Request, res: Response, account: string) {
  revoke(req);
  const key = randomUUID();
  const refresh = randomUUID();
  sessions.set(key, { account, refresh, expires: Date.now() + 60000 });
  refreshKeys.set(refresh, key);
  res.cookie(refreshName, refresh,cookieOptions);
  res.cookie(cookieName,key,cookieOptions);
}

/**
 * 识别开发环境的登录用户。
 * 缺少可用凭据时按当前分支的认证契约返回拒绝结果。
 */
function identity(req: Request, res: Response) {
  const session = sessions.get(sessionKey(req));

  // 检查开发凭据是否仍能识别当前账号。
  if (session && session.expires > Date.now()) return session.account;
  res.setHeader('X-EVA-Auth-Rejected', '1');
  res.send({ success: false, code: '0x000-00005' });
  return undefined;
}

// 代码中会兼容本地 service mock 以及部署站点的静态数据
export default {
  // 支持值为 Object 和 Array
  'GET /api/currentUser': (_req: Request, res: Response) => {
    // 演示用户缺少访问资格时返回未授权。
    if (!getAccess()) {
      res.status(401).send({
        data: {
          isLogin: false,
        },
        errorCode: '401',
        errorMessage: '请先登录！',
        success: true,
      });
      return;
    }
    res.send({
      success: true,
      data: {
        ...defaultUser,
        access: getAccess(),
      },
    });
  },
  // GET POST 可省略
  'GET /api/users': [
    {
      key: '1',
      name: 'John Brown',
      age: 32,
      address: 'New York No. 1 Lake Park',
    },
    {
      key: '2',
      name: 'Jim Green',
      age: 42,
      address: 'London No. 1 Lake Park',
    },
    {
      key: '3',
      name: 'Joe Black',
      age: 32,
      address: 'Sidney No. 1 Lake Park',
    },
  ],
  // 默认账号 admin / admin123，密码经前端 MD5 后再发到后端
  // MD5('admin123') === '0192023a7bbd73250516f069df18b500'
  // MD5('user123')  === '0a791842f52a0d33b25c4b62fcefa125'
  'POST /api/login/account': async (req: Request, res: Response) => {
    const { password, username, type } = req.body;
    await waitTime(500);
    const ADMIN_MD5 = '0192023a7bbd73250516f069df18b500';
    const USER_MD5 = '0a791842f52a0d33b25c4b62fcefa125';

    // 为管理员示例启用管理权限。
    if (password === ADMIN_MD5 && username === 'admin') {
      res.send({ status: 'ok', type, currentAuthority: 'admin' });
      access = 'admin';
      return;
    }

    // 为普通用户示例启用基础权限。
    if (password === USER_MD5 && username === 'user') {
      res.send({ status: 'ok', type, currentAuthority: 'user' });
      access = 'user';
      return;
    }

    // 兼容演示页的手机登录流程。
    if (type === 'mobile') {
      res.send({ status: 'ok', type, currentAuthority: 'admin' });
      access = 'admin';
      return;
    }
    res.send({ status: 'error', type, currentAuthority: 'guest' });
    access = 'guest';
  },

  /**
   * 模拟网页登录。
   * 校验演示账号后签发浏览器凭据，不通过响应正文传递凭据。
   */
  'POST /api/auth/login': async (req: Request, res: Response) => {
    const { account, password } = req.body;
    await waitTime(500);
    const ADMIN_MD5 = '0192023a7bbd73250516f069df18b500';
    const USER_MD5 = '0a791842f52a0d33b25c4b62fcefa125';

    // 只向匹配的测试账号颁发模拟凭据。
    if ((account === 'admin' && password === ADMIN_MD5) || (account === 'user' && password === USER_MD5)) {
      issue(req, res, account);
      res.send({ success: true, data: { user_info: { account, access: account } } });
      return;
    }
    res.status(401).send({ success: false, message: '账号或密码错误' });
  },

  /**
   * 模拟启动时恢复登录。
   * 仅在 Cookie 仍可识别用户时返回身份资料。
   */
  'GET /api/auth/session': (req: Request, res: Response) => {
    const account = identity(req, res);

    // 通过身份校验后返回启动资料。
    if (account) res.send({ success: true, data: { user_info: { account, access: account } } });
  },

  /**
   * 模拟刷新访问凭据。
   * 依次检查浏览器请求头、刷新凭据和到期时间。
   */
  'POST /api/auth/getAlpha': (req: Request, res: Response) => {
    // 拒绝缺少浏览器自定义头的写入。
    if (req.headers['x-eva-request'] !== '1') return res.sendStatus(403);
    const session = sessions.get(refreshKeys.get(sessionKey(req, refreshName)) ?? '');

    // 缺少刷新凭据时要求重新登录。
    if (!session) return res.send({ success: false, code: '0x000-00005' });

    // 访问凭据尚未到期时拒绝提前续签。
    if (session.expires > Date.now()) return res.status(409).send({ success: false, code: '0x000-00005' });
    issue(req, res, session.account);
    return res.send({ success: true });
  },

  /**
   * 模拟用户退出。
   * 删除当前浏览器对应的模拟凭据并通知浏览器清理 Cookie。
   */
  'POST /api/auth/logout': (req: Request, res: Response) => {
    revoke(req);
    res.clearCookie(refreshName, cookieOptions);
    res.clearCookie(cookieName, cookieOptions).send({ success: true });
  },
  // 远程菜单：暴露 sys / log / dev 三大块
  /**
   * 模拟菜单加载。
   * 通过身份校验后返回演示账号能够打开的业务页面。
   */
  'GET /api/auth/fetchMenus': (req: Request, res: Response) => {
    // 登录前不返回业务菜单。
    if (!identity(req, res)) return;
    res.send({
      success: true,
      data: [
        {
          name: '系统管理',
          path: '/sys',
          icon: 'setting',
          children: [
            { name: '用户管理', path: '/sys/account', icon: 'usergroup-add' },
            { name: '组织管理', path: '/sys/organization', icon: 'profile' },
            { name: '角色管理', path: '/sys/role', icon: 'solution' },
            { name: '模块管理', path: '/sys/module', icon: 'bars' },
            { name: '字典管理', path: '/sys/dictionary', icon: 'file' },
          ],
        },
        {
          name: '系统日志',
          path: '/log',
          icon: 'profile',
          children: [
            { name: '在线用户', path: '/log/online', icon: 'usergroup-add' },
            { name: '业务日志', path: '/log/biz', icon: 'profile' },
            { name: '错误日志', path: '/log/error', icon: 'flag' },
          ],
        },
        {
          name: '开发工具',
          path: '/dev',
          icon: 'rocket',
          children: [
            { name: '代码生成', path: '/dev/generator', icon: 'form' },
            { name: '工作流', path: '/dev/workflow', icon: 'radar-chart' },
          ],
        },
      ],
    });
  },
  // 字典数据：sys/dictionary、sys/role 的 DictSelector 会消费
  /**
   * 模拟字典初始化。
   * 身份有效时返回界面需要的字典映射。
   */
  'GET /api/auth/fetchDicts': (req: Request, res: Response) => {
    // 登录前不返回字典快照。
    if (!identity(req, res)) return;
    res.send({
      success: true,
      data: {
        dict_type: {
          '0001': '业务字典',
          '0002': '系统字典',
          '0003': '权限字典',
        },
        data_permission: {
          '0000': '本人',
          '0001': '本部门',
          '0002': '本部门及下级',
          '0003': '自定义',
          '9999': '全部',
        },
      },
    });
  },
  'POST /api/login/outLogin': (_req: Request, res: Response) => {
    access = '';
    res.send({ data: {}, success: true });
  },
  'GET /api/500': (_req: Request, res: Response) => {
    res.status(500).send({
      timestamp: 1513932555104,
      status: 500,
      error: 'error',
      message: 'error',
      path: '/base/category/list',
    });
  },
  'GET /api/404': (_req: Request, res: Response) => {
    res.status(404).send({
      timestamp: 1513932643431,
      status: 404,
      error: 'Not Found',
      message: 'No message available',
      path: '/base/category/list/2121212',
    });
  },
  'GET /api/403': (_req: Request, res: Response) => {
    res.status(403).send({
      timestamp: 1513932555104,
      status: 403,
      error: 'Forbidden',
      message: 'Forbidden',
      path: '/base/category/list',
    });
  },
  'GET /api/401': (_req: Request, res: Response) => {
    res.status(401).send({
      timestamp: 1513932555104,
      status: 401,
      error: 'Unauthorized',
      message: 'Unauthorized',
      path: '/base/category/list',
    });
  },

  'GET /api/login/captcha': async (_req: Request, res: Response) => {
    await waitTime(2000);
    return res.json('captcha-xxx');
  },
};