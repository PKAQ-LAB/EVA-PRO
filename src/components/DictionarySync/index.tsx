import { useModel } from '@umijs/max';
import { Alert, Button } from 'antd';
import { useLayoutEffect, useRef } from 'react';
import { fetchDict, fetchMenus } from '@/services/user';
import { isAuthExpiredError, redirectToLogin } from '@/utils/authState';
import { dataPermissionFromResponse } from '@/utils/dataPermission';
import {
  beginDictionarySession,
  createDictionarySync,
  dictionaryGeneration,
  dictionaryOwner,
  onDictionaryInvalidated,
  ownedDictionary,
  replaceMenuSnapshot,
} from '@/utils/dictionaryState';
import { extractMenus } from '@/utils/menuNavigation';
import { resourcePermissionFromResponse } from '@/utils/resourcePermission';
import { sessionVersions } from '@/utils/versionSync';

/**
 * 跟随会话同步字典。
 * 在页面可用时刷新当前身份对应的本地字典。
 */
export default function DictionarySync() {
  const { initialState, setInitialState } = useModel('@@initialState');
  const latest = useRef(initialState);
  latest.current = initialState;
  const refresh = useRef<() => Promise<unknown>>(() => Promise.resolve());
  const owner = dictionaryOwner(initialState?.currentUser);
  useLayoutEffect(() => {
    // 未确认登录身份时不启动同步。
    if (!owner || !latest.current?.currentUser) return;
    let epoch = dictionaryGeneration();
    const hasBootstrap =
      latest.current.dictOwner === owner &&
      latest.current.dictGeneration === epoch;

    // 缺少启动快照时新建同步代次。
    if (!hasBootstrap) {
      epoch = beginDictionarySession();
      setInitialState((state) =>
        state
          ? {
              ...state,
              dict: undefined,
              dictEtag: undefined,
              dictOwner: owner,
              dictGeneration: epoch,
              dictStatus: 'loading',
            }
          : state,
      );
      return;
    }

    /**
     * 核对同步任务归属。
     * 防止旧会话的异步结果替换新数据。
     */
    const current = () =>
      dictionaryGeneration() === epoch &&
      dictionaryOwner(latest.current?.currentUser) === owner;
    const sync = createDictionarySync({
      current,
      read: () => ({
        ...latest.current,
        dict: ownedDictionary(latest.current),
      }),
      update: (change) => {
        // 丢弃已切换会话的同步结果。
        if (!current()) return;
        setInitialState((state) => {
          // 写入前复核用户和会话代次。
          if (
            !state ||
            dictionaryGeneration() !== epoch ||
            dictionaryOwner(state.currentUser) !== owner
          )
            return state;
          const next = { ...state, ...change };
          latest.current = next;
          return next;
        });
      },
      load: async (etag, signal) => {
        try {
          return await fetchDict({ signal }, etag);
        } catch (error) {
          // 仅当前会话过期时返回登录页。
          if (current() && isAuthExpiredError(error)) redirectToLogin();
          throw error;
        }
      },
    });
    refresh.current = () => sync.synchronize();
    setInitialState((state) => {
      // 旧请求不得修改新会话状态。
      if (!state || !current()) return state;
      const next = {
        ...state,
        ...(!hasBootstrap
          ? {
              dict: undefined,
              dictEtag: undefined,
              dictStatus: 'error' as const,
            }
          : {}),
        dictOwner: owner,
        dictGeneration: epoch,
        fetchDict: () => sync.synchronize(true),
      };
      latest.current = next;
      return next;
    });

    // 首次进入或快照不属于当前用户时主动同步。
    if (!hasBootstrap || !ownedDictionary(latest.current))
      void sync.synchronize();
    const controller = new AbortController();
    const stop = sessionVersions().subscribe({
      dictionary: sync.synchronizeInBackground,
      menus: async () => {
        const { signal } = controller;
        try {
          // 已取消的菜单请求不再执行。
          if (!current() || signal.aborted) return;
          const response = await fetchMenus({ signal, skipErrorHandler: true });

          // 只处理当前会话成功返回的菜单。
          if (signal.aborted || !current() || response.success !== true) return;
          setInitialState((state) => {
            // 合并菜单前再次核验当前身份。
            if (
              !state?.currentUser ||
              signal.aborted ||
              !current() ||
              dictionaryOwner(state.currentUser) !== owner ||
              state.dictGeneration !== epoch
            )
              return state;
            // 新的用户引用同时触发 Umi Access 和布局的菜单快照更新。
            const currentUser = replaceMenuSnapshot(state.currentUser, {
              menus: extractMenus(response.data),
              resourcePermissionEnabled:
                resourcePermissionFromResponse(response),
              dataPermissionEnabled: dataPermissionFromResponse(response),
            });
            const next = { ...state, currentUser };
            latest.current = next;
            return next;
          });
        } catch (error) {
          // 忽略已取消任务的认证错误。
          if (!signal.aborted && current() && isAuthExpiredError(error))
            redirectToLogin();
        }
      },
    });
    const unsubscribe = onDictionaryInvalidated(() => {
      stop();
      controller.abort();
      sync.dispose();
      setInitialState((state) =>
        state
          ? {
              ...state,
              dict: undefined,
              dictEtag: undefined,
              dictOwner: undefined,
              dictGeneration: dictionaryGeneration(),
              dictStatus: 'error',
            }
          : state,
      );
    });
    return () => {
      stop();
      controller.abort();
      sync.dispose();
      unsubscribe();
    };
  }, [owner, initialState?.dictGeneration, setInitialState]);

  // 字典处于可用状态时隐藏恢复提示。
  if (
    initialState?.dictStatus !== 'stale' &&
    initialState?.dictStatus !== 'error'
  )
    return null;
  return (
    <Alert
      type="warning"
      title={
        ownedDictionary(initialState)
          ? '字典同步暂不可用，正在使用最近有效数据'
          : '字典暂不可用，请重试'
      }
      action={<Button onClick={() => void refresh.current()}>重试字典</Button>}
    />
  );
}
