import {
  DeleteOutlined,
  LockOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { useModel } from '@umijs/max';
import { Alert, App, Button, Divider, Form, Input, Tree } from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import { SideLayout } from '@/components';
import { useRecordView } from '@/components/RecordView';
import useMenuAccess from '@/utils/useMenuAccess';
import AOEForm, { type OperateType } from './aoeform';
import type { AccountItem, OrgNode, RoleItem } from './data.d';
import AccountList, { type AccountListHandle } from './list';
import RoleModal from './rolemodal';
import {
  deleteAccounts,
  getAccount,
  lockAccounts,
  queryOrgs,
  queryRoles,
} from './service';

const optionScopes = new WeakMap<object, string>();
// 只作为本地候选缓存的匿名版本，不用于身份认证或审计时间。
const optionScopePrefix = `${Date.now()}-${Math.random()}`;
let optionScopeSequence = 0;

/**
 * 隔离用户选项缓存。
 * 为每个登录用户对象生成独立的选项缓存标识。
 */
function optionScope(user?: object) {
  // 未登录时不复用已登录用户缓存。
  if (!user) return 'signed-out';
  let scope = optionScopes.get(user);

  // 首次遇到当前用户时分配独立缓存键。
  if (!scope) {
    scope = `${optionScopePrefix}-${++optionScopeSequence}`;
    optionScopes.set(user, scope);
  }
  return scope;
}

/**
 * 管理用户档案。
 * 协调部门筛选、用户详情与角色授权窗口。
 */
const SysAccountPage: React.FC = () => {
  const canAction = useMenuAccess('/sys/account');
  const { message: msg, modal } = App.useApp();
  const [searchForm] = Form.useForm();
  const [operateType, setOperateType] = useState<OperateType>('');
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [currentItem, setCurrentItem] = useState<AccountItem | null>(null);
  const detail = useRecordView<AccountItem>();
  const grantDetail = useRecordView<AccountItem>();
  const grantTarget = useRef('');
  const grantRequest = useRef(0);
  const grantReading = useRef(false);
  const detailIntent = useRef('');
  const detailId = useRef('');
  const previousDetail = useRef<AccountItem | null>(null);
  const retryingDetail = useRef(false);
  useEffect(() => {
    // 保留已加载资料供后续切换时使用。
    if (detail.data) previousDetail.current = detail.data;
  }, [detail.data]);
  const detailItem = detail.data ?? previousDetail.current;
  const { initialState } = useModel('@@initialState');
  const currentUser = initialState?.currentUser;
  const scope = optionScope(currentUser);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [query, setQuery] = useState<
    Record<string, unknown> & { deptId?: React.Key }
  >({});
  const listRef = useRef<AccountListHandle>(null);

  // 字典型数据 (orgs / roles) 走 React Query 缓存，避免每次重渲染都重拉
  const orgsQuery = useQuery<OrgNode[]>({
    queryKey: ['sys', 'orgs', scope],
    enabled:
      canAction('list') ||
      canAction('create') ||
      canAction('update') ||
      canAction('read'),
    queryFn: async () => {
      const res = await queryOrgs();
      return (res?.data ?? []) as OrgNode[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const rolesQuery = useQuery<RoleItem[]>({
    queryKey: ['sys', 'roles', scope],
    enabled:
      canAction('create') ||
      canAction('update') ||
      canAction('grantRole') ||
      canAction('read'),
    queryFn: async () => {
      const res = await queryRoles();

      // 角色查询失败时提示重试。
      if (res.success === false) throw new Error('角色列表加载失败');
      return (res?.data?.list ?? []) as RoleItem[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const orgs = orgsQuery.data ?? [];
  const roles = rolesQuery.data ?? [];

  /**
   * 重新获取表单选项。
   * 刷新当前身份可读取的部门和角色候选项。
   */
  const refreshOptions = (includeRoles = true) => {
    // 无登录身份时不刷新候选项。
    if (!currentUser) return;

    // 仅为需要部门信息的操作刷新组织树。
    if (
      canAction('list') ||
      canAction('create') ||
      canAction('update') ||
      canAction('read')
    )
      void orgsQuery.refetch();

    // 需要角色且具备维护权限时才加载角色。
    if (
      includeRoles &&
      (canAction('create') ||
        canAction('update') ||
        canAction('read') ||
        canAction('grantRole'))
    )
      void rolesQuery.refetch();
  };

  /**
   * 关闭用户表单。
   * 结束本轮编辑并清理窗口关联状态。
   */
  const closeForm = () => {
    detailIntent.current = '';
    detailId.current = '';
    previousDetail.current = null;
    detail.close();
    setOperateType('');
  };

  /**
   * 打开用户详情。
   * 优先显示窗口，异步补齐所选用户资料。
   */
  const openDetail = (item: AccountItem, mode: 'view' | 'edit') => {
    const id = item.id;

    // 根据详情模式核对目标标识与权限。
    if (!id || !canAction(mode === 'view' ? 'read' : 'update')) return;
    const intent = `${mode}:${id}`;

    // 忽略已处理的重复开窗请求。
    if (detailIntent.current === intent) return;
    detailIntent.current = intent;
    detailId.current = id;
    previousDetail.current = null;
    retryingDetail.current = false;
    setOperateType(mode);
    refreshOptions(mode === 'edit');
    void detail.read(id, async () => {
      const res = await getAccount(id);

      // 用户资料加载后再次校验操作权限。
      if (!canAction(mode === 'view' ? 'read' : 'update'))
        throw new Error('权限已变更');
      return res;
    });
  };

  /**
   * 重试用户详情。
   * 针对当前记录重新获取先前加载失败的数据。
   */
  const retryDetails = () => {
    const id = detailId.current;

    // 拦截重复或未授权的详情重试。
    if (
      !id ||
      retryingDetail.current ||
      !canAction(operateType === 'view' ? 'read' : 'update')
    )
      return;
    retryingDetail.current = true;
    void detail
      .read(id, async () => {
        const res = await getAccount(id);

        // 重试结果仍需满足当前入口权限。
        if (!canAction(operateType === 'view' ? 'read' : 'update'))
          throw new Error('权限已变更');
        return res;
      })
      .finally(() => {
        // 仅为仍在查看的用户结束重试。
        if (detailId.current === id) retryingDetail.current = false;
      });
  };

  /**
   * 刷新用户列表。
   * 保留当前查询上下文重新读取用户。
   */
  const refreshList = () => listRef.current?.refresh();

  // 解锁/锁定
  /**
   * 切换锁定状态。
   * 按记录当前状态选择锁定或解锁。
   */
  const handleLockSwitch = async (status: '0000' | '0001') => {
    // 缺少冻结权限时不改变账号状态。
    if (!canAction('freeze')) return;

    // 未勾选用户时不提交状态更新。
    if (selectedRowKeys.length === 0) return;
    const res = await lockAccounts(selectedRowKeys, status);

    // 账号状态更新成功后刷新列表。
    if (res.success) {
      msg.success(status === '0001' ? '锁定成功' : '解锁成功');
      setSelectedRowKeys([]);
      refreshList();
    }
  };

  // 批量删除
  /**
   * 删除多条记录。
   * 对勾选的记录执行批量删除。
   */
  const handleBatchDelete = async () => {
    // 未获删除权限时禁止批量操作。
    if (!canAction('delete')) return;

    // 无选中用户时不发起删除。
    if (selectedRowKeys.length === 0) return;
    const res = await deleteAccounts(selectedRowKeys);

    // 删除成功后清理选中项并刷新。
    if (res.success) {
      msg.success('删除成功');
      setSelectedRowKeys([]);
      refreshList();
    }
  };

  /**
   * 确认批量删除。
   * 在用户确认前保留当前选中集合。
   */
  const confirmBatchDelete = () => {
    modal.confirm({
      title: '确定要删除所选用户吗?',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: handleBatchDelete,
    });
  };

  /**
   * 查询当前列表。
   * 在当前部门范围内应用表单筛选条件。
   */
  const handleSearch = async () => {
    // 未经授权不按部门查询人员。
    if (!canAction('list')) return;
    const values = await searchForm.validateFields();
    setQuery((previous) => ({ ...values, deptId: previous.deptId }));
  };

  /**
   * 重置查询条件。
   * 清空表单筛选后重新加载列表。
   */
  const handleReset = () => {
    searchForm.resetFields();
    setQuery({});
  };

  /**
   * 按部门筛选用户。
   * 用树节点标识更新用户列表的查询范围。
   */
  const handleTreeSelect = (selectedKeys: React.Key[]) => {
    setQuery((prev) => ({ ...prev, deptId: selectedKeys[0] }));
  };

  /**
   * 新增用户。
   * 准备空白档案并展示可用的部门及角色。
   */
  const openCreate = () => {
    // 没有新增权限时不打开空白表单。
    if (!canAction('create')) return;
    detailIntent.current = '';
    detailId.current = '';
    previousDetail.current = null;
    detail.close();
    setCurrentItem(null);
    setOperateType('create');
    refreshOptions();
  };

  /**
   * 读取用户已有授权。
   * 根据目标用户标识获取已分配的角色。
   */
  const readGrantDetail = (id: string) => {
    // 无角色授权资格时不查询关联信息。
    if (!canAction('grantRole')) return;
    const request = ++grantRequest.current;
    grantReading.current = true;
    void grantDetail
      .read(id, async () => {
        const res = await getAccount(id);

        // 权限撤回后丢弃已读取的角色。
        if (!canAction('grantRole')) throw new Error('权限已变更');
        return res;
      })
      .finally(() => {
        // 避免旧请求重置新授权窗口的读取状态。
        if (grantRequest.current === request) grantReading.current = false;
      });
  };

  /**
   * 关闭角色授权。
   * 清除当前授权对象及对应窗口状态。
   */
  const closeRoleModal = () => {
    grantTarget.current = '';
    grantRequest.current += 1;
    grantReading.current = false;
    grantDetail.close();
    setRoleModalOpen(false);
    setCurrentItem(null);
  };

  /**
   * 打开角色授权。
   * 将目标用户与已分配角色绑定到授权窗口。
   */
  const openRoleModal = (item: AccountItem) => {
    // 无授权权限时不打开窗口。
    if (!canAction('grantRole')) return;

    // 跳过缺失标识或已经打开的授权对象。
    if (!item.id || grantTarget.current === item.id) return;
    grantTarget.current = item.id;
    setCurrentItem(item);
    setRoleModalOpen(true);

    // 当前身份有效时重新读取角色候选项。
    if (currentUser) void rolesQuery.refetch();
    readGrantDetail(item.id);
  };

  /**
   * 编辑用户。
   * 按当前用户标识读取可编辑的档案数据。
   */
  const openEditModal = (item: AccountItem) => {
    openDetail(item, 'edit');
  };

  return (
    <PageContainer
      className="eva-list-page"
      header={{ title: false, subTitle: false }}
      title="用户管理"
      subTitle="系统用户账号管理维护"
    >
      <div className="eva-ribbon">
        <div>
          {canAction('create') && (
            <Button
              type="primary"
              disabled={!canAction('create')}
              onClick={openCreate}
            >
              新增用户
            </Button>
          )}
          {selectedRowKeys.length > 0 && (
            <>
              <Divider type="vertical" />
              {canAction('delete') && (
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  disabled={!canAction('delete')}
                  onClick={confirmBatchDelete}
                >
                  删除用户
                </Button>
              )}
              <Divider type="vertical" />
              {canAction('freeze') && (
                <Button
                  icon={<LockOutlined />}
                  disabled={!canAction('freeze')}
                  onClick={() => handleLockSwitch('0001')}
                >
                  锁定
                </Button>
              )}
              <Divider type="vertical" />
              {canAction('freeze') && (
                <Button
                  icon={<UnlockOutlined />}
                  disabled={!canAction('freeze')}
                  onClick={() => handleLockSwitch('0000')}
                >
                  解锁
                </Button>
              )}
            </>
          )}
        </div>
        <div>
          <Form
            className="eva-table-search"
            form={searchForm}
            layout="inline"
            onFinish={handleSearch}
          >
            <Form.Item label="账号" name="account">
              <Input placeholder="输入账号搜索" />
            </Form.Item>
            <Form.Item label="姓名" name="name">
              <Input placeholder="输入用户名称搜索" />
            </Form.Item>
            <Form.Item label="手机" name="tel">
              <Input placeholder="输入手机号搜索" />
            </Form.Item>
            <Form.Item>
              {canAction('list') && (
                <Button type="primary" htmlType="submit">
                  查询
                </Button>
              )}
              <Divider type="vertical" />
              {canAction('list') && (
                <Button htmlType="button" onClick={handleReset}>
                  重置
                </Button>
              )}
            </Form.Item>
          </Form>
        </div>
      </div>

      {selectedRowKeys.length > 0 && (
        <div className="eva-alert">
          <Alert
            showIcon
            type="info"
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
        </div>
      )}

      <div className="eva-body">
        <SideLayout
          title="所属部门"
          className="eva-list-side-layout"
          body={
            <Tree
              showLine
              blockNode
              selectedKeys={query.deptId === undefined ? [] : [query.deptId]}
              onSelect={handleTreeSelect}
              treeData={orgs as never}
              fieldNames={{ title: 'title', key: 'id', children: 'children' }}
            />
          }
        >
          <AccountList
            innerRef={listRef}
            query={query}
            selectedRowKeys={selectedRowKeys}
            setSelectedRowKeys={setSelectedRowKeys}
            onEdit={openEditModal}
            onView={(item) => openDetail(item, 'view')}
            onGrant={openRoleModal}
          />
        </SideLayout>
      </div>

      {operateType !== '' && (
        <AOEForm
          key={`${operateType}:${operateType === 'create' ? 'new' : detailId.current}`}
          operateType={operateType}
          currentItem={operateType === 'create' ? null : detailItem}
          onRetryDetails={retryDetails}
          detailsLoading={operateType !== 'create' && detail.loading}
          detailsError={operateType !== 'create' ? detail.error : undefined}
          orgs={orgs}
          orgsLoading={orgsQuery.isFetching}
          orgsError={orgsQuery.isError}
          onRetryOrgs={() => {
            void orgsQuery.refetch();
          }}
          roles={roles}
          rolesLoading={rolesQuery.isFetching}
          rolesError={rolesQuery.isError}
          onRetryRoles={() => {
            void rolesQuery.refetch();
          }}
          onClose={closeForm}
          onSuccess={refreshList}
        />
      )}
      {roleModalOpen && (
        <RoleModal
          key={`grant:${currentItem?.id ?? ''}`}
          open={roleModalOpen}
          targetId={currentItem?.id ?? ''}
          onClose={closeRoleModal}
          roles={roles}
          currentItem={grantDetail.data ?? null}
          detailsLoading={grantDetail.loading}
          detailsError={grantDetail.error}
          onRetryDetails={() => {
            // 只为尚未加载的授权目标重试。
            if (grantTarget.current && !grantReading.current)
              readGrantDetail(grantTarget.current);
          }}
          rolesLoading={rolesQuery.isPending || rolesQuery.isFetching}
          rolesError={rolesQuery.isError}
          onRetryRoles={() => void rolesQuery.refetch()}
        />
      )}
    </PageContainer>
  );
};

export default SysAccountPage;
