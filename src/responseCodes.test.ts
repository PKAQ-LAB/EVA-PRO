import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { errorConfig } from './requestErrorConfig';
import { authSuccess, fetchSession } from './services/auth';
import { fetchDict } from './services/user';
import { isAuthExpiredCode, isAuthExpiredError } from './utils/authState';
import { DictionaryIntegrityError } from './utils/dictionaryState';
import {
  needsSessionCheck,
  recheckSharedSession,
} from './utils/sessionRecovery';
import {
  recordRotation,
  rotationSchedule,
  watchSessionActivity,
} from './utils/tokenRefresh';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@umijs/max', () => ({
  request: mocks.request,
  history: { location: {} },
}));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  '0000',
  '0001',
  '0003',
  '0005',
  '0x00100-00001',
  '0x00100-00002',
  '0x00100-00003',
  '0x00100-00004',
  '0x00100-00005',
  '0x00203-00001',
  '0x00203-00002',
  '0x00203-00003',
])('成功码 %s 仅在缺少成功标志时生效', (code) => {
  expect(authSuccess({ code })).toBe(true);
  expect(authSuccess({ code, success: false })).toBe(false);
  const check = errorConfig.errorConfig?.errorThrower;

  // 统一错误处理也要识别新旧结果，避免请求先被拦截。
  if (!check) throw new Error('缺少统一错误处理');
  expect(() => check({ code })).not.toThrow();
  expect(() => check({ code, success: false })).toThrow();
});

it.each(['0x000-00005', '0x00200-00005'])(
  '首次匿名收到 %s 直接显示登录页',
  async (code) => {
    const error = { response: { status: 401, data: { code } } };
    expect(needsSessionCheck(error)).toBe(true);
    mocks.request.mockRejectedValueOnce(error);
    vi.stubGlobal('fetch', vi.fn());
    await expect(fetchSession('startup')).resolves.toBeUndefined();
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it.each([
  '0x000-00003',
  '0x000-00011',
  '0x000-00012',
  '0x000-00023',
  '0x00200-00003',
  '0x00200-00009',
  '0x00200-00010',
  '0x00200-00011',
])('身份明确失效 %s 无需轮换复核，HTTP 403 不撤销身份', (code) => {
  expect(isAuthExpiredCode(code)).toBe(true);
  expect(needsSessionCheck({ response: { status: 401, data: { code } } })).toBe(
    false,
  );
  expect(
    isAuthExpiredError({ response: { status: 403, data: { code } } }),
  ).toBe(false);
});

it.each([
  '0x0000-10002',
  '0x000-00006',
  '0x000-00024',
  '0x00303-00002',
  '0x00200-00006',
  '0x00200-00012',
])('字典拒绝 %s 丢弃无效快照并保留登录', async (code) => {
  expect(isAuthExpiredCode(code)).toBe(false);
  mocks.request.mockRejectedValueOnce({
    response: { status: 409, data: { code } },
  });
  await expect(fetchDict()).rejects.toBeInstanceOf(DictionaryIntegrityError);
});

it('不同模块同序号和登录警告均不能冒充成功或过期', () => {
  expect(isAuthExpiredCode('0x00101-00005')).toBe(false);
  expect(authSuccess({ code: '0x00203-00004' })).toBe(false);
  expect(authSuccess({ code: '0x00100-99999' })).toBe(false);
});

it('会话复核仍拒绝明确失败的成功码响应', async () => {
  const data = {
    code: '0x00100-00001',
    data: { user_info: { account: 'fixture' } },
  };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(data))
      .mockResolvedValueOnce(Response.json({ ...data, success: false })),
  );
  await expect(recheckSharedSession('')).resolves.toEqual(data);
  await expect(recheckSharedSession('')).rejects.toThrow(
    '暂时无法验证登录状态',
  );
});

it('按新码接受轮换结果且不发起额外复核', async () => {
  const spy = vi.spyOn(window, 'addEventListener');
  recordRotation(Date.now() - 1, 1);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        code: '0x00100-00001',
        data: { generation: 2, rotateAt: Date.now() + 600000 },
      }),
    ),
  );
  const stop = watchSessionActivity();
  try {
    const onActivity = spy.mock.calls.find(
      ([name]) => name === 'pointerdown',
    )?.[1] as EventListener;
    onActivity({ isTrusted: true } as Event);
    await vi.waitFor(() => expect(rotationSchedule()?.generation).toBe(2));
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    stop();
  }
});
