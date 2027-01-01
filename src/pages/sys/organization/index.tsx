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
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import OrgAOEForm, { type OperateType } from './aoeform';
import type { OrgItem } from './data.d';
import { deleteOrgs, getOrg, queryOrgs, sortOrgs } from './service';

const { Search } = Input;

/**
 * 管理组织树。
 * 协调组织筛选、上下级调整与同级排序。
 */
const SysOrganizationPage: React.FC = () => {
  const canAction = useMenuAccess('/sys/organization');
  const { initialState } = useModel('@@initialState');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const canList = canAction('list');
  const canSave = canAction('create');
  const canDelete = canAction('delete');
  const canSort = canAction('sort');

  /**
   * 核对组织读取权限。
   * 判断当前用户能否读取目标组织记录。
   */
  const canRead = (_record: OrgItem) => canAction('read');

  /**
   * 检查部门写入资格。
   * 根据当前操作上下文判断能否修改部门。
   */
  const canWrite = () => canAction('update');
  const queryScope = useId();
  const queryIdentity = useRef({ user: initialState?.currentUser, version: 0 });

  // 切换用户后重新隔离组织树查询。
  if (queryIdentity.current.user !== initialState?.currentUser)
    queryIdentity.current = {
      user: initialState?.currentUser,
      version: queryIdentity.current.version + 1,
    };
  const intl = useIntl();
  const view = useRecordView<OrgItem>();

  /**
   * 查看部门。
   * 按选中记录展示只读资料。
   */
  const handleView = (record: OrgItem) => {
    // 无权读取当前部门时不打开详情。
    if (!canRead(record)) return;
    setCurrentItem({ id: record.id });
    setOperateType('view');
    void view.read(record.id, async () => {
      // 获取资料前再次核验组织读取权限。
      if (!canRead(record)) throw new Error('无权限查看部门');
      const res = await getOrg(record.id);

      // 不展示权限撤销后返回的组织资料。
      if (!canRead(record)) throw new Error('权限已变更');
      return res;
    });
  };
  const { message: msg, modal } = App.useApp();
  const [operateType, setOperateType] = useState<OperateType>('');
  const [currentItem, setCurrentItem] = useState<Partial<OrgItem>>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [searchName, setSearchName] = useState<string>('');

  const orgsQuery = useQuery<OrgItem[]>({
    queryKey: ['sys', 'orgs', queryScope, queryIdentity.current.version],
    enabled: canList,
    queryFn: async () => {
      // 列表未授权时不请求组织树。
      if (!canAction('list')) return [];
      const res = await queryOrgs();

      // 返回时复核组织列表权限。
      if (!canAction('list')) return [];
      return (res?.data ?? []) as OrgItem[];
    },
  });

  const allData = canList ? (orgsQuery.data ?? []) : [];
  const live = useRef({ allData, selectedRowKeys, searchName });
  live.current = { allData, selectedRowKeys, searchName };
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
   * 刷新部门树。
   * 在操作结束后重新读取部门数据。
   */
  const refresh = () => {
    // 仍可读取组织列表时才重新拉取。
    if (canAction('list')) return orgsQuery.refetch();
    return undefined;
  };

  /**
   * 新增部门。
   * 根据所选上级准备新增节点的表单。
   */
  const handleAdd = (record?: OrgItem) => {
    // 禁止在不可维护的组织下创建部门。
    if (
      !canAction('create') ||
      (record && (record.status !== '0001' || record.frozen === 9999))
    )
      return;
    view.close();
    setCurrentItem(record ? { parentId: record.id } : {});
    setOperateType('create');
  };

  /**
   * 编辑部门。
   * 使用所选记录回填编辑窗口。
   */
  const handleEdit = (record: OrgItem) => {
    // 只允许修改可维护且状态正常的组织。
    if (!canWrite() || record.status !== '0001' || record.frozen === 9999)
      return;

    // 缺失部门标识时提示无法编辑。
    if (!record.id) {
      modal.warning({ title: '提示', content: '没有选择记录' });
      return;
    }
    setCurrentItem({ id: record.id });
    setOperateType('edit');
    void view.read(record.id, async () => {
      // 加载部门前检查更新权限。
      if (!canWrite()) throw new Error('无权限编辑部门');
      const res = await getOrg(record.id);

      // 回填编辑窗口前复核修改权限。
      if (!canWrite()) throw new Error('权限已变更');
      return res;
    });
  };

  /**
   * 删除部门。
   * 在删除前检查是否仍有下级节点。
   */
  const handleDelete = async (record: OrgItem) => {
    // 删除部门前检查资源授权。
    if (!canAction('delete')) return;
    const current = findTreeNode(live.current.allData, record.id);

    // 排除已失效、只读或受限的部门。
    if (!current || current.frozen === 9999 || current.status !== '0001')
      return;
    const [blockItem] = getDeleteBlockers(live.current.allData, [record.id]);

    // 先处理仍有关联下级的部门。
    if (blockItem) {
      msg.error(`错误：[${record.name}] 存在子节点，无法删除`);
      return;
    }
    const res = await deleteOrgs([record.id]);

    // 删除成功后清除选中状态并刷新。
    if (res.success) {
      setSelectedRowKeys((keys) => keys.filter((key) => key !== record.id));
      refresh();
    }
  };

  /**
   * 删除多条记录。
   * 对勾选的记录执行批量删除。
   */
  const handleBatchDelete = async (ids: string[]) => {
    // 只有授权完整且选中项有效时才能批量删除。
    if (
      !canAction('delete') ||
      !ids.length ||
      ids.length !== live.current.selectedRowKeys.length ||
      !ids.every((id) => live.current.selectedRowKeys.includes(id))
    )
      return;

    // 逐个确认目标仍在树中且允许删除。
    if (
      ids.some((id) => {
        const record = findTreeNode(live.current.allData, id);
        return !record || record.frozen === 9999 || record.status === '9999';
      })
    )
      return;
    const [blockItem] = getDeleteBlockers(live.current.allData, ids);

    // 不允许批量删除遗留未处理的子部门。
    if (blockItem) {
      msg.error(`错误：[${blockItem.name}] 存在子节点，无法删除`);
      return;
    }
    const res = await deleteOrgs(ids);

    // 批量删除成功后刷新组织树。
    if (res.success) {
      setSelectedRowKeys([]);
      refresh();
    }
  };

  /**
   * 确认删除部门。
   * 在用户确认后再移除选中的部门。
   */
  const confirmDelete = (record: OrgItem) => {
    // 无权删除时不打开确认框。
    if (!canAction('delete')) return;
    modal.confirm({
      title: '确定要删除吗？',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => canAction('delete') && handleDelete(record),
    });
  };

  /**
   * 确认批量删除。
   * 在用户确认前保留当前选中集合。
   */
  const confirmBatchDelete = () => {
    // 无权删除时不显示批量确认。
    if (!canAction('delete')) return;
    const ids = [...live.current.selectedRowKeys];
    modal.confirm({
      title: '确定要删除选中的条目吗?',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => canAction('delete') && handleBatchDelete(ids),
    });
  };

  /**
   * 调整同级顺序。
   * 根据目标位置提交相邻节点的排序变更。
   */
  const handleSort = async (record: OrgItem, direction: 'up' | 'down') => {
    // 筛选中或没有排序权限时禁止移动。
    if (!canAction('sort') || live.current.searchName) return;
    const move = getSiblingMove(live.current.allData, record.id, direction);

    // 没有相邻节点时保持原位。
    if (!move) return;

    // 只在允许调整的部门之间交换顺序。
    if (
      move.current.status !== '0001' ||
      move.current.frozen === 9999 ||
      move.target.frozen === 9999
    )
      return;
    const res = await sortOrgs({
      id: record.id,
      oldSort: move.current.orders,
      newSort: move.target.orders,
    });

    // 保存成功后读取后台的实际排序。
    if (res.success) refresh();
  };

  const columns: TableColumnsType<OrgItem> = [
    textColumn<OrgItem>('单位/部门名称', 'name', 240),
    textColumn<OrgItem>('所属单位/部门', 'parentName', 240),
    {
      title: '排序',
      dataIndex: 'orders',
      width: 150,
      align: 'right',
      render: (text, record) => {
        // 受限部门不显示操作入口。
        if (record.status !== '0001') return '';

        // 筛选、只读或无授权时隐藏排序操作。
        if (searchName || !canSort || record.frozen === 9999) return text;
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
          {canRead(record) && (
            <Button type="link" size="small" onClick={() => handleView(record)}>
              查看
            </Button>
          )}
          {record.status === '0001' && record.frozen !== 9999 && (
            <div
              style={{ textAlign: 'center' }}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              {canSave && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => handleAdd(record)}
                >
                  添加下级
                </Button>
              )}
              {canAction('update') && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => handleEdit(record)}
                >
                  编辑
                </Button>
              )}
              {canDelete && (
                <Button
                  type="link"
                  size="small"
                  danger
                  className="eva-delete-link"
                  onClick={() => confirmDelete(record)}
                >
                  删除
                </Button>
              )}
            </div>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <PageContainer
      className="eva-list-page"
      header={{ title: false, subTitle: false }}
      title="组织（部门）管理"
      subTitle="系统组织架构管理维护"
    >
      <div className="eva-ribbon">
        <div>
          {canSave && (
            <Button
              icon={<PlusOutlined />}
              type="primary"
              onClick={() => handleAdd()}
              loading={orgsQuery.isLoading}
            >
              新增部门
            </Button>
          )}
          {canDelete && selectedRowKeys.length > 0 && (
            <>
              <Divider type="vertical" />
              <Button danger onClick={confirmBatchDelete}>
                删除部门
              </Button>
            </>
          )}
        </div>
        <div>
          <Search
            disabled={!canList}
            placeholder="输入组织名称以搜索"
            onSearch={(value) => {
              setSelectedRowKeys([]);
              setSearchName(value.trim());
            }}
            style={{ width: 280 }}
          />
        </div>
      </div>
      <div className="eva-body">
        {canDelete && selectedRowKeys.length > 0 && (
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
        <Table<OrgItem>
          className="eva-page-table"
          size="small"
          pagination={false}
          dataSource={data}
          loading={orgsQuery.isLoading}
          columns={columns}
          rowKey="id"
          scroll={{ x: 1100, y: '100%' }}
          rowSelection={
            searchName || !canDelete
              ? undefined
              : {
                  selectedRowKeys,
                  onChange: (keys) => setSelectedRowKeys(keys.map(String)),
                  getCheckboxProps: (record) => ({
                    disabled: record.frozen === 9999,
                  }),
                }
          }
          onRow={(record) => viewRow(() => handleView(record))}
          rowClassName={(record) =>
            clsx({
              'eva-locked': record.frozen === 1,
              'eva-readonly': record.frozen === 9999,
            })
          }
        />
      </div>

      {operateType !== '' && (
        <OrgAOEForm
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
          canAction={canAction}
        />
      )}
    </PageContainer>
  );
};

export default SysOrganizationPage;
