import {
  CaretDownOutlined,
  CaretUpOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { useIntl, useModel } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Divider,
  Input,
  Table,
  type TableColumnsType,
} from 'antd';
import clsx from 'clsx';
import React, { useId, useMemo, useRef, useState } from 'react';
import IconMap from '@/appicon';
import { useRecordView, viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  TextCell,
  textColumn,
} from '@/components/TablePresentation';
import {
  filterTree,
  findTreeNode,
  getDeleteBlockers,
  getSiblingMove,
} from '@/utils/treeOperations';
import useMenuAccess from '@/utils/useMenuAccess';
import { frozenText } from '../status';
import ModuleAOEForm, { type OperateType } from './aoeform';
import type { ModuleItem } from './data.d';
import {
  deleteModules,
  getModule,
  queryModules,
  sortModules,
  switchModuleStatus,
} from './service';

const { Search } = Input;

/**
 * 管理模块树。
 * 协调模块层级、资源配置、状态和排序。
 */
const SysModulePage: React.FC = () => {
  const canAction = useMenuAccess('/sys/module');
  const { initialState } = useModel('@@initialState');
  const queryScope = useId();
  const queryIdentity = useRef({ user: initialState?.currentUser, version: 0 });

  // 按当前用户隔离模块树查询。
  if (queryIdentity.current.user !== initialState?.currentUser)
    queryIdentity.current = {
      user: initialState?.currentUser,
      version: queryIdentity.current.version + 1,
    };
  const intl = useIntl();
  const view = useRecordView<ModuleItem>();

  /**
   * 查看模块。
   * 按选中记录展示只读资料。
   */
  const handleView = (record: ModuleItem) => {
    // 没有读取权限时不打开模块详情。
    if (!canAction('read')) return;
    setCurrentItem({ id: record.id });
    setOperateType('view');
    void view.read(record.id, async () => {
      // 请求发出前核对模块读取权限。
      if (!canAction('read')) throw new Error('无权限');
      const res = await getModule(record.id);

      // 权限变化后不再展示模块详情。
      if (!canAction('read')) throw new Error('权限已变更');
      return res;
    });
  };
  const { message: msg, modal } = App.useApp();
  const [operateType, setOperateType] = useState<OperateType>('');
  const [currentItem, setCurrentItem] = useState<Partial<ModuleItem>>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [searchName, setSearchName] = useState<string>('');
  const statusBusy = useRef(false);
  const [statusId, setStatusId] = useState<string | null>(null);

  const modulesQuery = useQuery<ModuleItem[]>({
    queryKey: ['sys', 'modules', queryScope, queryIdentity.current.version],
    enabled: canAction('list'),
    queryFn: async () => {
      // 查询模块树前核对列表权限。
      if (!canAction('list')) throw new Error('无列表权限');
      const res = await queryModules();

      // 拒绝返回时已失去权限的模块树。
      if (!canAction('list')) throw new Error('权限已变更');
      return (res?.data ?? []) as ModuleItem[];
    },
  });

  const allData = modulesQuery.data ?? [];
  const data = useMemo(
    () =>
      searchName
        ? filterTree(
            allData,
            (node) => node.name?.includes(searchName) ?? false,
          )
        : allData,
    [allData, searchName],
  );

  /**
   * 刷新模块树。
   * 在操作结束后重新读取模块数据。
   */
  const refresh = () => modulesQuery.refetch();

  /**
   * 判断父模块是否受限。
   * 检查上级状态以限制对子模块的操作。
   */
  const parentLocked = (record: ModuleItem) =>
    findTreeNode(allData, record.parentId)?.frozen === 1;

  /**
   * 调整模块状态。
   * 根据目标状态提交模块启用或停用操作。
   */
  const handleStatus = (record: ModuleItem) => {
    // 没有冻结权限时不切换状态。
    if (!canAction('freeze')) return;

    // 拦截只读节点及进行中的状态切换。
    if (
      statusBusy.current ||
      record.frozen === 9999 ||
      record.status === '9999'
    )
      return;
    const unlock = record.frozen === 1;

    // 解锁下级前必须先解锁上级。
    if (unlock && parentLocked(record)) {
      msg.info('请先解锁上级模块');
      return;
    }
    statusBusy.current = true;
    setStatusId(record.id);

    /**
     * 释放操作占用。
     * 让下一次操作能够重新进入处理流程。
     */
    const release = () => {
      statusBusy.current = false;
      setStatusId(null);
    };

    /**
     * 提交模块修改。
     * 在请求期间保护当前操作，结束后解除占用。
     */
    const submit = async () => {
      // 确认期间若权限撤销则释放操作占用。
      if (!canAction('freeze')) {
        release();
        return;
      }
      try {
        const res = await switchModuleStatus(
          record.id,
          unlock ? '0000' : '0001',
        );

        // 模块状态更新失败时保留旧状态。
        if (res.success !== true) throw new Error('状态修改失败');
        await refresh();
        msg.success(unlock ? '解锁成功' : '锁定成功');
      } catch {
        msg.error('状态修改失败，请重试');
      } finally {
        release();
      }
    };

    // 存在子模块时先确认级联影响。
    if (record.children?.length) {
      modal.confirm({
        title: unlock
          ? '确定解锁模块及其子孙节点？'
          : '确定锁定模块及其子孙节点？',
        content: '该操作会级联更新所有子孙节点，只读节点保持不变。',
        okText: '确定',
        cancelText: '取消',
        onOk: submit,
        onCancel: release,
      });
    } else {
      void submit();
    }
  };

  /**
   * 新增模块。
   * 根据所选上级准备新增节点的表单。
   */
  const handleAdd = (record?: ModuleItem) => {
    // 没有创建权限时不新增模块。
    if (!canAction('create')) return;
    view.close();
    setCurrentItem(
      record ? { parentId: record.id, routeUrl: record.routeUrl ?? '' } : {},
    );
    setOperateType('create');
  };

  /**
   * 编辑模块。
   * 使用所选记录回填编辑窗口。
   */
  const handleEdit = (record: ModuleItem) => {
    // 没有修改权限时不进入编辑。
    if (!canAction('update')) return;

    // 缺失模块标识时提示无法编辑。
    if (!record.id) {
      modal.warning({ title: '提示', content: '没有选择记录' });
      return;
    }
    setCurrentItem({ id: record.id });
    setOperateType('edit');
    void view.read(record.id, async () => {
      // 读取编辑资料前核对修改权限。
      if (!canAction('update')) throw new Error('无权限');
      const res = await getModule(record.id);

      // 回填前确认仍可编辑当前模块。
      if (!canAction('update')) throw new Error('权限已变更');
      return res;
    });
  };

  /**
   * 删除模块。
   * 在删除前检查是否仍有下级节点。
   */
  const handleDelete = async (record: ModuleItem) => {
    // 删除模块前核对资源权限。
    if (!canAction('delete')) return;
    const [blockItem] = getDeleteBlockers(allData, [record.id]);

    // 存在未处理下级时禁止删除模块。
    if (blockItem) {
      msg.error(`错误：[${record.name}] 存在子节点，无法删除`);
      return;
    }
    const res = await deleteModules([record.id]);

    // 删除成功后清理选中项并重载模块树。
    if (res.success) {
      setSelectedRowKeys((keys) => keys.filter((key) => key !== record.id));
      refresh();
    }
  };

  /**
   * 删除多条记录。
   * 对勾选的记录执行批量删除。
   */
  const handleBatchDelete = async () => {
    // 批量删除也需要具备删除权限。
    if (!canAction('delete')) return;
    const [blockItem] = getDeleteBlockers(allData, selectedRowKeys);

    // 批量操作遇到受限节点时整体停止。
    if (blockItem) {
      msg.error(`错误：[${blockItem.name}] 存在子节点，无法删除`);
      return;
    }
    const res = await deleteModules(selectedRowKeys);

    // 批量删除完成后刷新选中状态。
    if (res.success) {
      setSelectedRowKeys([]);
      refresh();
    }
  };

  /**
   * 确认删除模块。
   * 在用户确认后再移除选中的模块。
   */
  const confirmDelete = (record: ModuleItem) => {
    modal.confirm({
      title: '确定要删除吗？',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => handleDelete(record),
    });
  };

  /**
   * 确认批量删除。
   * 在用户确认前保留当前选中集合。
   */
  const confirmBatchDelete = () => {
    modal.confirm({
      title: '确定要删除选中的条目吗?',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: handleBatchDelete,
    });
  };

  /**
   * 调整同级顺序。
   * 根据目标位置提交相邻节点的排序变更。
   */
  const handleSort = async (record: ModuleItem, direction: 'up' | 'down') => {
    // 无排序权限时保留原顺序。
    if (!canAction('sort')) return;
    const move = getSiblingMove(allData, record.id, direction);

    // 同级没有对应位置时无需移动。
    if (!move) return;
    const res = await sortModules({
      id: record.id,
      oldSort: record.orders,
      newSort: move.target.orders,
    });

    // 排序保存成功后重新获取模块树。
    if (res.success) refresh();
  };

  const columns: TableColumnsType<ModuleItem> = [
    textColumn<ModuleItem>('模块名称', 'name', 240),
    {
      title: '图标',
      dataIndex: 'icon',
      width: 100,
      ellipsis: { showTitle: false },
      render: (_, record) => (
        <TextCell text={record.icon}>
          {record.icon ? (IconMap[record.icon] ?? record.icon) : null}
        </TextCell>
      ),
    },
    {
      title: '路由地址',
      dataIndex: 'routeUrl',
      width: 260,
      ellipsis: { showTitle: false },
      render: (_, record) => <TextCell text={record.routeUrl} />,
    },
    textColumn<ModuleItem>('上级模块', 'parentName', 200),
    {
      title: '排序',
      dataIndex: 'orders',
      width: 150,
      align: 'right',
      render: (text, record) => {
        // 筛选状态或未获授权时隐藏排序入口。
        if (searchName || !canAction('sort')) return text;
        const moveDown = getSiblingMove(allData, record.id, 'down');
        const moveUp = getSiblingMove(allData, record.id, 'up');
        return (
          <div data-no-row-view>
            <TextCell text={text} maxWidth={48} />
            <Divider type="vertical" />
            {moveDown ? (
              <CaretDownOutlined
                onClick={(event) => {
                  event.stopPropagation();
                  handleSort(record, 'down');
                }}
                style={{ color: '#098FFF', cursor: 'pointer' }}
              />
            ) : (
              <CaretDownOutlined style={{ opacity: 0.3 }} />
            )}
            <Divider type="vertical" />
            {moveUp ? (
              <CaretUpOutlined
                onClick={(event) => {
                  event.stopPropagation();
                  handleSort(record, 'up');
                }}
                style={{ color: '#098FFF', cursor: 'pointer' }}
              />
            ) : (
              <CaretUpOutlined style={{ opacity: 0.3 }} />
            )}
          </div>
        );
      },
    },
    {
      title: '状态',
      dataIndex: 'frozen',
      width: 110,
      align: 'center',
      ellipsis: { showTitle: false },
      render: (_, record) => (
        <TextCell text={frozenText(intl, record.frozen)} />
      ),
    },
    {
      title: '操作',
      ...actionColumn(300),
      render: (_, record) => (
        <ActionGroup>
          {canAction('read') && (
            <Button
              type="link"
              size="small"
              disabled={!canAction('read')}
              onClick={() => handleView(record)}
            >
              查看
            </Button>
          )}
          {canAction('create') && (
            <Button
              type="link"
              size="small"
              disabled={!canAction('create')}
              onClick={() => handleAdd(record)}
            >
              添加下级
            </Button>
          )}
          <Divider type="vertical" />
          {canAction('update') && (
            <Button
              type="link"
              size="small"
              disabled={!canAction('update')}
              onClick={() => handleEdit(record)}
            >
              编辑
            </Button>
          )}
          {record.frozen !== 9999 &&
            record.status !== '9999' &&
            canAction('freeze') && (
              <Button
                type="link"
                size="small"
                loading={statusId === record.id}
                disabled={
                  !canAction('freeze') ||
                  statusId !== null ||
                  (record.frozen === 1 && parentLocked(record))
                }
                title={
                  record.frozen === 1 && parentLocked(record)
                    ? '请先解锁上级模块'
                    : undefined
                }
                onClick={() => handleStatus(record)}
              >
                {record.frozen === 1 ? '解锁' : '锁定'}
              </Button>
            )}
          {record.status !== '9999' && record.status !== '0000' && (
            <>
              <Divider type="vertical" />
              {canAction('delete') && (
                <a
                  className="eva-delete-link"
                  onClick={() => confirmDelete(record)}
                >
                  删除
                </a>
              )}
            </>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <PageContainer
      className="eva-list-page"
      header={{ title: false, subTitle: false }}
      title="模块管理"
      subTitle="系统模块（菜单）管理维护"
    >
      <div className="eva-ribbon">
        <div>
          {canAction('create') && (
            <Button
              icon={<PlusOutlined />}
              type="primary"
              disabled={!canAction('create')}
              onClick={() => handleAdd()}
              loading={modulesQuery.isLoading}
            >
              新增模块
            </Button>
          )}
          {selectedRowKeys.length > 0 && (
            <>
              <Divider type="vertical" />
              {canAction('delete') && (
                <Button
                  danger
                  disabled={!canAction('delete')}
                  onClick={confirmBatchDelete}
                >
                  删除模块
                </Button>
              )}
            </>
          )}
        </div>
        <div>
          <Search
            placeholder="输入模块名称以搜索"
            onSearch={(value) => {
              setSelectedRowKeys([]);
              setSearchName(value.trim());
            }}
            style={{ width: 280 }}
          />
        </div>
      </div>
      <div className="eva-body">
        {selectedRowKeys.length > 0 && (
          <Alert
            style={{ marginTop: 8, marginBottom: 8 }}
            type="info"
            showIcon
            message={
              <div>
                已选择{' '}
                <a style={{ fontWeight: 600 }}>{selectedRowKeys.length}</a> 项
                <a
                  style={{ marginLeft: 24 }}
                  onClick={() => setSelectedRowKeys([])}
                >
                  清空选择
                </a>
              </div>
            }
          />
        )}
        <Table<ModuleItem>
          className="eva-page-table"
          scroll={{ x: 1450, y: '100%' }}
          onRow={(record) => viewRow(() => handleView(record))}
          size="small"
          columns={columns}
          dataSource={data}
          loading={modulesQuery.isLoading}
          rowKey="id"
          pagination={false}
          rowSelection={
            searchName
              ? undefined
              : {
                  selectedRowKeys,
                  onChange: (keys) => setSelectedRowKeys(keys.map(String)),
                  getCheckboxProps: (record) => ({
                    disabled: record.frozen === 9999,
                  }),
                }
          }
          rowClassName={(record) =>
            clsx({
              'eva-locked': record.frozen === 1,
              'eva-readonly': record.frozen === 9999,
            })
          }
          expandable={{ defaultExpandAllRows: true }}
        />
      </div>

      {operateType !== '' && (
        <ModuleAOEForm
          key={`${operateType}:${currentItem.id ?? 'create'}`}
          operateType={operateType}
          currentItem={
            operateType !== 'create' ? (view.data ?? currentItem) : currentItem
          }
          detailsLoading={operateType !== 'create' && view.loading}
          detailsError={operateType !== 'create' ? view.error : undefined}
          data={allData}
          onClose={() => {
            view.close();
            setOperateType('');
          }}
          onSuccess={refresh}
        />
      )}
    </PageContainer>
  );
};

export default SysModulePage;
