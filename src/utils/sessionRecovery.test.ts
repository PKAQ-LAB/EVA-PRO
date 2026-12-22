import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchSession, login } from '@/services/auth';
import { logoutPending, pendingLogoutKey, sessionChanged } from './authState';
import { recheckSharedSession, SharedSessionLost } from './sessionRecovery';
import { recordRotation, watchSessionActivity } from './tokenRefresh';

const expired = {
  response: { status: 401, data: { success: false, code: '0x000-00005' } },
};
const success = {
  success: true,
  data: {
    user_info: { account: 'fixture' },
    rotateAt: Date.now() + 600000,
    generation: 2,
  },
};
function reply(status = 200, data: unknown = success) {
  return new Response(JSON.stringify(data), { status });
}
const mocks = vi.hoisted(() => ({ request: vi.fn(), redirect: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: mocks.request }));
vi.mock('./authState', async (original) => ({
  ...(await original<typeof import('./authState')>()),
  redirectToLogin: mocks.redirect,
}));
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('全新浏览器首次收到明确失效只执行一次只读查询', async () => {
  mocks.request.mockRejectedValueOnce(expired);
  vi.stubGlobal('fetch', vi.fn());
  await expect(fetchSession('startup')).resolves.toBeUndefined();
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
    '/api/auth/session',
    expect.objectContaining({ method: 'GET' }),
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(localStorage.getItem('eva.session.rotateAt')).toBeNull();
});

it.each(['version', 'schedule', 'during', 'bare'])(
  '已有会话迹象或拒绝原因不清时保留启动复核 %s',
  async (kind) => {
    // 模拟其他页面已有登录周期或轮换计划。
    if (kind === 'version') sessionChanged();
    // 仅有 Cookie 的旧登录可能尚未写入登录代次。
    if (kind === 'schedule') recordRotation(Date.now(), 1);
    mocks.request.mockImplementationOnce(async () => {
      // 模拟请求期间另一标签页成功换号。
      if (kind === 'during') recordRotation(Date.now(), 1);
      throw kind === 'bare' ? { response: { status: 401 } } : expired;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply()),
    );
    await expect(fetchSession('startup')).resolves.toEqual(success);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  },
);

it('启动校验中切换账号时迟到成功不得覆盖新的轮换记录', async () => {
  mocks.request.mockImplementationOnce(async () => {
    sessionChanged();
    return success;
  });
  await expect(fetchSession('startup')).rejects.toThrow('登录状态已变更');
  expect(localStorage.getItem('eva.session.rotateAt')).toBeNull();
});

it.each([403, 503, 'offline'])(
  '首次请求失败保留错误并拒绝误判为匿名 %s',
  async (kind) => {
    const error =
      kind === 'offline'
        ? new TypeError('断网')
        : { response: { status: kind } };
    mocks.request.mockRejectedValueOnce(error);
    vi.stubGlobal('fetch', vi.fn());
    await expect(fetchSession('startup')).rejects.toBe(error);
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  },
);

it('旧 ID 返回 401 后，启动时重新读取当前 Cookie 的身份', async () => {
  mocks.request.mockRejectedValueOnce(expired);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => reply()),
  );
  await expect(fetchSession()).resolves.toEqual(success);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    '/api/auth/session',
    expect.objectContaining({ method: 'GET', cache: 'no-store' }),
  );
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it('当前 Cookie 也连续返回 401 时转到登录且不再提交旧 ID 退出', async () => {
  mocks.request.mockRejectedValueOnce(expired);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => reply(401, expired.response.data)),
  );
  await expect(fetchSession()).rejects.toBeInstanceOf(SharedSessionLost);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(logoutPending()).toBe(false);
  expect(mocks.redirect).toHaveBeenCalledOnce();
});

it('并发失效最多进行两次只读重验，确认为旧凭据后转为可重新登录的状态', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => reply(401, expired.response.data)),
  );
  const result = await Promise.allSettled([
    recheckSharedSession(''),
    recheckSharedSession(''),
  ]);
  expect(
    result.every(
      (r) => r.status === 'rejected' && r.reason instanceof SharedSessionLost,
    ),
  ).toBe(true);
  expect(mocks.redirect).toHaveBeenCalledOnce();
  expect(logoutPending()).toBe(false);
  mocks.request.mockResolvedValue(success);
  await login({ account: 'fixture' });
  expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/login',
  ]);
  expect(logoutPending()).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/session',
    '/api/auth/session',
  ]);
});

it('显式退出遇到 401，复核也已失效时允许重新登录', async () => {
  localStorage.setItem(pendingLogoutKey, '1');
  mocks.request.mockRejectedValueOnce(expired).mockResolvedValueOnce(success);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => reply(401, expired.response.data)),
  );
  await expect(login({ account: 'fixture' })).resolves.toEqual(success);
  expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/logout',
    '/api/auth/login',
  ]);
  expect(logoutPending()).toBe(false);
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it('显式退出遇到 401，当前 Cookie 仍有效时再撤销一次', async () => {
  localStorage.setItem(pendingLogoutKey, '1');
  mocks.request.mockRejectedValueOnce(expired).mockResolvedValue(success);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => reply()),
  );
  await login({ account: 'fixture' });
  expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/logout',
    '/api/auth/logout',
    '/api/auth/login',
  ]);
});

it.each([503, 'network'])(
  '重验出现 %s 保留本地状态及待撤销标记',
  async (kind) => {
    localStorage.setItem(pendingLogoutKey, '1');
    mocks.request.mockRejectedValueOnce(expired);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (kind === 'network') throw new Error('offline');
        return reply(503, { success: false });
      }),
    );
    await expect(login({ account: 'fixture' })).rejects.toThrow();
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(logoutPending()).toBe(true);
    expect(mocks.redirect).not.toHaveBeenCalled();
  },
);

it('重验期间换账号时不清除新会话', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      sessionChanged();
      return reply(401, { success: false });
    }),
  );
  await expect(recheckSharedSession('')).rejects.toThrow('登录状态已变更');
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it('活动轮换和会话复核均断网时保留当前页面，不误退出或反复重试', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('断网')));
  const listeners = vi.spyOn(window, 'addEventListener');
  recordRotation(Date.now() - 1, 1);
  const before = localStorage.getItem('eva.session.rotateAt');
  const stop = watchSessionActivity();
  try {
    const activity = listeners.mock.calls.find(
      ([name]) => name === 'pointerdown',
    )?.[1] as EventListener;
    activity({ isTrusted: true } as Event);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    activity({ isTrusted: true } as Event);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(localStorage.getItem('eva.session.rotateAt')).toBe(before);
  } finally {
    stop();
  }
});

it.each([
  [true, false],
  [false, false],
  [true, true],
  [false, true],
])(
  '轮换后检查共享 Cookie（有效=%s，响应丢失=%s）',
  async (valid, disconnected) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/rotate') {
          if (disconnected) throw new TypeError('连接中断');
          return reply(401, expired.response.data);
        }
        return valid ? reply() : reply(401, expired.response.data);
      }),
    );
    const listeners = vi.spyOn(window, 'addEventListener');
    recordRotation(Date.now() - 1, 1);
    const stop = watchSessionActivity();
    try {
      const activity = listeners.mock.calls.find(
        ([name]) => name === 'pointerdown',
      )?.[1] as EventListener;
      activity({ isTrusted: true } as Event);
      if (valid)
        await vi.waitFor(() =>
          expect(
            JSON.parse(localStorage.getItem('eva.session.rotateAt') || '{}')
              .generation,
          ).toBe(2),
        );
      else
        await vi.waitFor(() => expect(mocks.redirect).toHaveBeenCalledOnce());
      expect(
        vi
          .mocked(fetch)
          .mock.calls.filter(([url]) => url === '/api/auth/rotate'),
      ).toHaveLength(1);
    } finally {
      stop();
    }
  },
);
