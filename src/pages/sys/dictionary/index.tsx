import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { useModel } from '@umijs/max';
import { Alert, App, Button, Spin } from 'antd';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { SideLayout } from '@/components';
import useMenuAccess from '@/utils/useMenuAccess';
import useLeaveGuard from '../account/useLeaveGuard';
import DictAOEForm, { type OperateType } from './aoeform';
import type { DictItem } from './data.d';
import DictListView from './list';
import {
  completeContract,
  dictIdentity,
  hasCategory,
  isReadonlyDict,
} from './readonly';
import {
  type DictListResponse,
  deleteDict,
  getDict,
  queryDicts,
} from './service';

/**
 * 管理分类字典。
 * 协调左侧字典选择与右侧主项、明细的编辑。
 */
const SysDictionaryPage: React.FC = () => {
  const { initialState } = useModel('@@initialState');
  const queryScope = useId();
  const user = initialState?.currentUser;
  const identity = useRef({ user, version: 0 });

  // 身份变更时切换字典操作版本。
  if (identity.current.user !== user)
    identity.current = { user, version: identity.current.version + 1 };
  const version = identity.current.version;
  const canAction = useMenuAccess('/sys/dictionary');
  const accessRef = useRef(canAction);
  accessRef.current = canAction;
  const { message: msg, modal } = App.useApp();
  const [operateType, setOperateType] = useState<OperateType>('');
  const [currentItem, setCurrentItem] = useState<Partial<DictItem>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const dirtyRef = useRef(false);
  const busyRef = useRef(false);
  const loadingRef = useRef(false);
  const requestId = useRef(0);
  const pendingAction = useRef<() => void>(() => {});

  /**
   * 同步未保存状态。
   * 让切换字典时能够识别尚未提交的修改。
   */
  const onDirtyChange = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);

  /**
   * 同步提交状态。
   * 保存期间避免再次操作当前字典。
   */
  const onBusyChange = useCallback((value: boolean) => {
    busyRef.current = value;
    setBusy(value);
  }, []);
  const guard = useLeaveGuard({
    identity: `dictionary:${version}:${dictIdentity(currentItem)}:${operateType}`,
    dirty,
    busy: busy || loading,
    isBusy: () => busyRef.current || loadingRef.current,
    onClose: () => pendingAction.current(),
    onClean: () => onDirtyChange(false),
    onBlocked: () => msg.info('加载中...'),
    modal,
  });

  /**
   * 切换当前字典。
   * 处理未保存内容后再展示新选择的字典。
   */
  const changeSelection = (action: () => void) => {
    pendingAction.current = () => {
      // 仅执行属于当前版本的回调。
      if (identity.current.version === version) action();
    };
    guard.requestClose();
  };
  useEffect(
    () => () => {
      requestId.current += 1;
    },
    [],
  );

  const dictsQuery = useQuery<DictListResponse>({
    queryKey: ['sys', 'dicts', queryScope, version],
    enabled: accessRef.current('list'),
    queryFn: async () => {
      // 请求前核对字典列表权限。
      if (!accessRef.current('list')) throw new Error('无读取权限');
      const res = await queryDicts();

      // 身份变化或权限撤销后拒绝旧列表。
      if (identity.current.version !== version || !accessRef.current('list'))
        throw new Error('身份已变更');

      // 服务端读取失败时不采用返回数据。
      if (res.success !== true) throw new Error('字典列表加载失败');
      return res;
    },
  });

  const data = accessRef.current('list') ? (dictsQuery.data?.data ?? []) : [];
  const grouped =
    !dictsQuery.isError &&
    completeContract(data, dictsQuery.data?.businessWritable);
  const ready = !dictsQuery.isFetching && !dictsQuery.isError;
  const live = useRef({
    data,
    grouped,
    ready,
    businessWritable: dictsQuery.data?.businessWritable,
    currentItem,
    version,
  });
  live.current = {
    data,
    grouped,
    ready,
    businessWritable: dictsQuery.data?.businessWritable,
    currentItem,
    version,
  };

  /**
   * 检查业务字典新增条件。
   * 结合当前写入资格与新增资源权限决定入口是否可用。
   */
  const canCreate = () =>
    live.current.ready &&
    live.current.grouped &&
    live.current.businessWritable === true &&
    accessRef.current('create');

  /**
   * 检查字典写入资格。
   * 根据当前操作上下文判断能否修改字典。
   */
  const canWrite = (record: Partial<DictItem>, key = 'update') => {
    const state = live.current;
    const current = state.data.find(
      (row) => dictIdentity(row) === dictIdentity(record),
    );
    return (
      identity.current.version === state.version &&
      state.ready &&
      state.grouped &&
      state.businessWritable === true &&
      !isReadonlyDict(record) &&
      current !== undefined &&
      !isReadonlyDict(current) &&
      accessRef.current(key)
    );
  };

  /**
   * 检查字典删除条件。
   * 只允许删除当前有权限操作的业务字典。
   */
  const canDelete = (record: DictItem) =>
    canWrite(record, 'delete') &&
    !record.lines?.some((line) => line.frozen === 9999);
  const permissionRef = useRef<() => boolean>(() => false);
  permissionRef.current = () =>
    live.current.currentItem.id
      ? canWrite(live.current.currentItem)
      : canCreate();
  useEffect(() => {
    requestId.current += 1;
    setCurrentItem({});
    setOperateType('');
    setDetailError('');
    setLoading(false);
    loadingRef.current = false;
  }, [version]);

  /**
   * 刷新字典列表。
   * 在操作结束后重新读取字典数据。
   */
  const refresh = () => dictsQuery.refetch();

  /**
   * 更新字典快照。
   * 在保存后让依赖字典的界面获取最新数据。
   */
  const refreshDictState = async () => {
    const sync = initialState?.fetchDict?.();
    await refresh();

    // 放弃旧身份发起的刷新。
    if (identity.current.version !== version) return;
    await sync;
  };

  /**
   * 创建业务字典。
   * 准备新增主项并切换右侧编辑区域。
   */
  const handleCreate = () => {
    // 无业务字典新增资格时不进入创建流程。
    if (!canCreate()) return;
    changeSelection(() => {
      // 切换前再次核对新增资格。
      if (!canCreate()) return;
      requestId.current += 1;
      setDetailError('');
      setCurrentItem({});
      setOperateType('create');
    });
  };

  /**
   * 编辑字典。
   * 选择左侧字典后在右侧读取主项和明细。
   */
  const handleEdit = (record: DictItem) => {
    // 未授权时不加载字典资料。
    if (!accessRef.current('list')) return;

    // 已选中同一条字典时不重复加载。
    if (
      dictIdentity(currentItem) === dictIdentity(record) &&
      operateType === 'edit'
    )
      return;
    const previousDirty = dirtyRef.current;
    changeSelection(() => {
      const id = ++requestId.current;
      loadingRef.current = true;
      setLoading(true);
      setDetailError('');
      void getDict(record.id, hasCategory(record) ? record.category : undefined)
        .then((res) => {
          // 忽略先前选择或身份对应的详情。
          if (
            id !== requestId.current ||
            identity.current.version !== version ||
            !accessRef.current('list')
          )
            return;

          // 详情为空时禁止进入编辑。
          if (res.success !== true || !res.data) {
            throw new Error('未返回字典详情');
          }

          // 返回记录必须匹配选中标识。
          if (res.data.id == null || String(res.data.id) !== String(record.id))
            throw new Error('字典身份不匹配');

          // 防止系统和业务字典之间发生错误回填。
          if (hasCategory(record) && res.data.category !== record.category)
            throw new Error('字典分类不匹配');
          setCurrentItem(res.data);
          setOperateType(
            !canWrite(record) || isReadonlyDict(res.data) ? 'view' : 'edit',
          );
        })
        .catch(() => {
          // 旧请求失败不得覆盖新选择。
          if (id !== requestId.current) return;
          onDirtyChange(previousDirty);
          setDetailError('字典详情加载失败，请重新选择重试');
        })
        .finally(() => {
          // 旧请求不能结束新选择的加载状态。
          if (id !== requestId.current) return;
          loadingRef.current = false;
          setLoading(false);
        });
    });
  };

  /**
   * 删除字典。
   * 根据选中的记录标识处理删除。
   */
  const handleDelete = (record: DictItem) => {
    // 无删除资格时不生成删除操作。
    if (!canDelete(record)) return undefined;
    const previousDirty = dirtyRef.current;

    /**
     * 移除选中字典。
     * 删除后重新同步列表与本地字典状态。
     */
    const remove = async () => {
      // 确认后重新核对身份和删除资格。
      if (identity.current.version !== version || !canDelete(record)) return;

      // 读取或提交期间禁止并发删除。
      if (loadingRef.current || busyRef.current) return;
      loadingRef.current = true;
      setLoading(true);
      try {
        const res = await deleteDict(record.id);

        // 删除返回后校验操作身份。
        if (identity.current.version !== version) return;

        // 删除失败时保留当前字典。
        if (!res.success) throw new Error('删除失败');

        // 清空已被删除的当前字典。
        if (dictIdentity(currentItem) === dictIdentity(record)) {
          setCurrentItem({});
          setOperateType('');
        }
        msg.success('删除成功');
        await refreshDictState();
      } catch {
        // 不向新身份展示旧请求的失败提示。
        if (identity.current.version !== version) return;
        onDirtyChange(previousDirty);
        msg.error('删除失败，请重试');
      } finally {
        // 仅为发起删除的身份解除加载状态。
        if (identity.current.version === version) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    };

    // 删除当前项前先处理未保存的修改。
    if (dictIdentity(currentItem) === dictIdentity(record)) {
      changeSelection(() => void remove());
      return undefined;
    }
    return remove();
  };

  return (
    <PageContainer
      className="eva-list-page"
      header={{ title: false, subTitle: false }}
      title="字典管理"
      subTitle="系统字典（码表）管理维护"
    >
      <div className="eva-body">
        {dictsQuery.isError && (
          <Alert
            type="error"
            showIcon
            title="字典列表加载失败"
            action={<Button onClick={() => void refresh()}>重试</Button>}
          />
        )}
        <SideLayout
          className="eva-list-side-layout"
          collapsible={false}
          title="字典分组"
          width="40%"
          bodyStyle={{ padding: 0, overflow: 'hidden', display: 'flex' }}
          layoutStyle={{ flex: '1 1 0', minHeight: 0 }}
          body={
            <DictListView
              grouped={grouped}
              canCreate={canCreate()}
              createVisible={canAction('create')}
              canDelete={canDelete}
              data={data}
              loading={dictsQuery.isLoading}
              onCreate={handleCreate}
              onEdit={handleEdit}
              selectedId={dictIdentity(currentItem)}
              onDelete={handleDelete}
            />
          }
        >
          {!grouped && !dictsQuery.isLoading && (
            <Alert
              className="eva-view-notice"
              type="warning"
              showIcon
              title="分类维护契约尚未完整提供，当前字典仅供读取"
            />
          )}
          {detailError && <Alert type="error" showIcon title={detailError} />}
          <Spin spinning={loading} description="加载中...">
            <DictAOEForm
              operateType={operateType}
              writeVisible={canAction(
                operateType === 'create' ? 'create' : 'update',
              )}
              setOperateType={setOperateType}
              currentItem={currentItem}
              loading={loading}
              canWrite={() =>
                identity.current.version === version && permissionRef.current()
              }
              onDirtyChange={onDirtyChange}
              onBusyChange={onBusyChange}
              onSuccess={refreshDictState}
            />
          </Spin>
        </SideLayout>
      </div>
    </PageContainer>
  );
};

export default SysDictionaryPage;
