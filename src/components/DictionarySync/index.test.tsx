import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import access from '@/access';
import {
  beginDictionarySession,
  DictionaryIntegrityError,
  type DictionaryState,
  dictionaryFields,
  dictionaryGeneration,
} from '@/utils/dictionaryState';
import { sessionVersions } from '@/utils/versionSync';
import DictionarySync from './index';

const mocks = vi.hoisted(() => ({
  state: {} as DictionaryState & { fetchDict?: () => Promise<unknown> },
  set: vi.fn(),
  load: vi.fn(),
  menus: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock('@umijs/max', () => ({
  useModel: () => ({ initialState: mocks.state, setInitialState: mocks.set }),
}));
vi.mock('@/services/user', () => ({
  fetchDict: mocks.load,
  fetchMenus: mocks.menus,
}));
vi.mock('@/utils/authState', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/authState')>();
  return {
    ...actual,
    redirectToLogin: mocks.redirect,
  };
});
const etag = `W/"dict-v1-${'a'.repeat(64)}"`;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const user = { id: '1', tenantId: '0' };
  mocks.state = {
    currentUser: user,
    ...dictionaryFields(user, beginDictionarySession(), {
      kind: 'updated',
      data: { TYPE: { a: '旧' } },
      etag,
    }),
  };
  mocks.set.mockImplementation(
    (updater: (state: typeof mocks.state) => typeof mocks.state) => {
      mocks.state = updater(mocks.state);
    },
  );
  mocks.load.mockResolvedValue({ kind: 'unchanged', etag });
  mocks.redirect.mockImplementation(() => {
    beginDictionarySession();
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('运行时最终鉴权失效沿原退出入口清代次及快照', async () => {
  render(<DictionarySync />);
  const epoch = dictionaryGeneration();
  mocks.load.mockRejectedValueOnce(
    Object.assign(new DictionaryIntegrityError('expired'), {
      response: { status: 401 },
    }),
  );
  await act(async () => {
    await mocks.state.fetchDict?.();
  });
  expect(mocks.redirect).toHaveBeenCalledTimes(1);
  expect(dictionaryGeneration()).toBeGreaterThan(epoch);
  expect(mocks.state.dict).toBeUndefined();
  expect(mocks.state.dictEtag).toBeUndefined();
});

it.each([403, 409])('运行时普通%d不按登录失效退出', async (status) => {
  render(<DictionarySync />);
  mocks.load.mockRejectedValueOnce(
    Object.assign(new DictionaryIntegrityError('unavailable'), {
      response: { status },
    }),
  );
  await act(async () => {
    await mocks.state.fetchDict?.();
  });
  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(mocks.state.dict).toBeUndefined();
});

it('运行时旧身份迟到401不能退出新身份', async () => {
  const view = render(<DictionarySync />);
  let reject: (error: unknown) => void = () => {};
  mocks.load.mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  let old: Promise<unknown> | undefined;
  act(() => {
    old = mocks.state.fetchDict?.();
  });
  mocks.state = { ...mocks.state, currentUser: { id: 'new', tenantId: '0' } };
  view.rerender(<DictionarySync />);
  await act(async () => {
    reject(
      Object.assign(new DictionaryIntegrityError('expired'), {
        response: { status: 401 },
      }),
    );
    await old;
  });
  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(mocks.state.currentUser).toEqual({ id: 'new', tenantId: '0' });
});
it('字典不再轮询或监听窗口唤醒，保存后仍条件刷新', async () => {
  render(<DictionarySync />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(120000);
    fireEvent.focus(window);
    fireEvent.online(window);
    fireEvent(document, new Event('visibilitychange'));
  });
  expect(mocks.load).not.toHaveBeenCalled();
  await act(async () => {
    await mocks.state.fetchDict?.();
  });
  expect(mocks.load).toHaveBeenCalledTimes(1);
  expect(mocks.load.mock.calls[0][1]).toBe(etag);
});

it.each([
  ['断网', new TypeError('Failed to fetch')],
  ['超时', new DOMException('timeout', 'TimeoutError')],
  ['网关不可用', { response: { status: 503 } }],
])('自动同步遇到%s时保留页面，下次正常响应再同步', async (_, error) => {
  const versions = sessionVersions();
  versions.observe({ 'x-eva-version': '1.1.1' }, 'menus');
  versions.observe({ 'x-eva-version': '1.1.1' }, 'dictionary');
  const view = render(<DictionarySync />);
  const before = mocks.state;
  mocks.load.mockRejectedValueOnce(error);
  mocks.menus.mockRejectedValueOnce(error);
  const headers = { 'x-eva-version': '2.2.2' };
  await act(async () => {
    versions.observe(headers);
  });
  view.rerender(<DictionarySync />);
  expect(mocks.state).toBe(before);
  expect(view.queryByRole('alert')).toBeNull();
  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(mocks.load).toHaveBeenCalledTimes(1);
  expect(mocks.menus).toHaveBeenCalledTimes(1);
  mocks.load.mockResolvedValueOnce({
    kind: 'updated',
    data: { TYPE: { a: '恢复' } },
    etag,
  });
  mocks.menus.mockResolvedValueOnce({ success: true, data: [] });
  await act(async () => {
    versions.observe(headers);
  });
  expect(mocks.load).toHaveBeenCalledTimes(2);
  expect(mocks.menus).toHaveBeenCalledTimes(2);
  expect(mocks.state.dict).toEqual({ TYPE: { a: '恢复' } });
});

it('菜单与权限同时变化只取一次，更新真实 Access 和布局依赖的身份引用', async () => {
  const versions = sessionVersions();
  versions.observe({ 'x-eva-version': '1.1.1' }, 'menus');
  versions.observe({ 'x-eva-version': '1.1.1' }, 'dictionary');
  const user = mocks.state.currentUser;
  const menu = { id: 'role', routeUrl: '/sys/role', resources: ['read'] };
  mocks.menus.mockResolvedValue({
    success: true,
    data: [menu],
    resourcePermissionEnabled: true,
    dataPermissionEnabled: false,
  });
  render(<DictionarySync />);
  await act(async () => {
    versions.observe({ 'x-eva-version': '1.2.2' });
    versions.observe({ 'x-eva-version': '1.2.2' });
  });
  expect(mocks.menus).toHaveBeenCalledTimes(1);
  expect(mocks.load).not.toHaveBeenCalled();
  expect(mocks.state.currentUser).not.toBe(user);
  expect(mocks.state.currentUser).toMatchObject({
    menus: [menu],
    dataPermissionEnabled: false,
  });
  const permissions = access(mocks.state as Parameters<typeof access>[0]);
  expect(permissions.canAction('/sys/role', 'read')).toBe(true);
  expect(permissions.canAction('/sys/role', 'edit')).toBe(false);
});

it('退出后旧菜单返回不会覆盖新身份', async () => {
  let finish!: (value: unknown) => void;
  mocks.menus.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(<DictionarySync />);
  await act(async () => {
    sessionVersions().observe({ 'x-eva-version': '1.2.2' });
    beginDictionarySession();
    mocks.state.currentUser = { id: 'new' };
    finish({ success: true, data: [{ id: 'old' }] });
  });
  expect(mocks.state.currentUser).toEqual({ id: 'new' });
});

it('换tenant立即清snapshotetag，下一初始化全量；退出代次清理', async () => {
  const view = render(<DictionarySync />);
  mocks.state = { ...mocks.state, currentUser: { id: '1', tenantId: '2' } };
  mocks.load.mockResolvedValue({
    kind: 'updated',
    data: { TYPE: { a: '新' } },
    etag,
  });
  view.rerender(<DictionarySync />);
  expect(mocks.state.dict).toBeUndefined();
  expect(mocks.state.dictEtag).toBeUndefined();
  await act(async () => {
    view.rerender(<DictionarySync />);
  });
  expect(mocks.load.mock.calls[0][1]).toBeUndefined();
  expect(mocks.state.dict).toEqual({ TYPE: { a: '新' } });
  act(() => {
    beginDictionarySession();
  });
  expect(mocks.state.dict).toBeUndefined();
  expect(mocks.state.dictEtag).toBeUndefined();
});
