import { createHash } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';

const account = 'e2e-user';
const password = 'e2e-test-password';
const userInfo = { id: 'e2e-user-id', account, name: '浏览器测试用户' };
const sessionCookie = 'eva_e2e_session=authenticated';
const roleName = '浏览器测试角色';
const roleMenu = {
  name: '系统管理',
  id: 'e2e-sys',
  routeUrl: '/sys',
  children: [
    {
      id: 'e2e-role-menu',
      name: '角色管理',
      routeUrl: '/sys/role',
      resources: ['list'],
    },
  ],
};

/**
 * 模拟浏览器登录所需的 EVA 接口。
 * 用本地会话 Cookie 检查后续请求，所有未声明的 API 请求直接在测试中拒绝。
 */
async function mockLoginService(page: Page) {
  await page.context().route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const endpoint = `${request.method()} ${path}`;
    const success = { success: true, code: '0000' };

    // 只有测试账号提交正确的登录请求才会获得模拟会话。
    if (endpoint === 'POST /api/auth/login') {
      const body = request.postDataJSON();
      const expectedPassword = createHash('md5').update(password).digest('hex');

      if (body.account !== account || body.password !== expectedPassword) {
        return route.fulfill({ status: 401, json: { success: false } });
      }
      return route.fulfill({
        headers: {
          'set-cookie': `${sessionCookie}; Path=/; HttpOnly; SameSite=Lax`,
        },
        json: { ...success, data: { user_info: userInfo } },
      });
    }

    // 菜单、字典与受保护的数据都需要登录后签发的 Cookie。
    if (
      !(await request.headerValue('cookie'))
        ?.split('; ')
        .includes(sessionCookie)
    ) {
      return route.fulfill({ status: 401, json: { success: false } });
    }
    switch (endpoint) {
      case 'GET /api/auth/session':
        return route.fulfill({
          json: { ...success, data: { user_info: userInfo } },
        });
      case 'GET /api/auth/fetchMenus':
        return route.fulfill({
          json: {
            ...success,
            resourcePermissionEnabled: true,
            data: [roleMenu],
          },
        });
      case 'GET /api/auth/fetchDicts':
        return route.fulfill({
          headers: { etag: `W/"dict-v1-${'0'.repeat(64)}"` },
          json: { ...success, data: {} },
        });
      case 'GET /api/sys/role/list':
        return route.fulfill({
          json: {
            ...success,
            data: { records: [{ id: 'e2e-role', name: roleName }], total: 1 },
          },
        });
      default:
        return route.fulfill({ status: 404, json: { success: false } });
    }
  });
}

test.beforeEach(async ({ page }) => {
  await mockLoginService(page);
  await page.goto('/#/user/login');
  // 开发服务先返回编译占位页，首屏的等待包含 Utoopack 第一次生成登录模块的时间。
  await page.getByPlaceholder('请输入账号').waitFor({
    state: 'attached',
    timeout: 75_000,
  });
});

test('登录页显示 EVA 品牌和账号密码表单', async ({ page }) => {
  await expect(
    page.getByText('Eva Admin Pro', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: '欢迎回来！' })).toBeVisible();
  await expect(page.getByPlaceholder('请输入账号')).toBeEditable();
  await expect(page.getByPlaceholder('请输入密码')).toBeEditable();
});

test('登录后进入菜单首个叶子页面，刷新后保留会话', async ({ page }) => {
  await page.getByPlaceholder('请输入账号').fill(account);
  await page.getByPlaceholder('请输入密码').fill(password);
  await page.getByRole('button', { name: /登\s*录/ }).click();

  await expect(page).toHaveURL(/#\/sys\/role$/);
  await expect(page.getByText(roleName, { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(roleName, { exact: true }).first()).toBeVisible();
  await expect(page).toHaveURL(/#\/sys\/role$/);
});
