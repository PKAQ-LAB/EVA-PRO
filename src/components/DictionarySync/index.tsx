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

export default function DictionarySync() {
  const { initialState, setInitialState } = useModel('@@initialState');
  const latest = useRef(initialState);
  latest.current = initialState;
  const refresh = useRef<() => Promise<unknown>>(() => Promise.resolve());
  const owner = dictionaryOwner(initialState?.currentUser);
  useLayoutEffect(() => {
    if (!owner || !latest.current?.currentUser) return;
    let epoch = dictionaryGeneration();
    const hasBootstrap =
      latest.current.dictOwner === owner &&
      latest.current.dictGeneration === epoch;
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
        if (!current()) return;
        setInitialState((state) => {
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
          if (current() && isAuthExpiredError(error)) redirectToLogin();
          throw error;
        }
      },
    });
    refresh.current = () => sync.synchronize();
    setInitialState((state) => {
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
    if (!hasBootstrap || !ownedDictionary(latest.current))
      void sync.synchronize();
    const controller = new AbortController();
    const stop = sessionVersions().subscribe({
      dictionary: sync.synchronizeInBackground,
      menus: async () => {
        const { signal } = controller;
        try {
          if (!current() || signal.aborted) return;
          const response = await fetchMenus({ signal, skipErrorHandler: true });
          if (signal.aborted || !current() || response.success !== true) return;
          setInitialState((state) => {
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
