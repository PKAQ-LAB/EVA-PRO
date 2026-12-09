import {
  DeleteOutlined,
  LockOutlined,
  PlusOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  PageContainer,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import { useIntl } from '@umijs/max';
import { Alert, App, Button, Divider, Form, Input } from 'antd';
import clsx from 'clsx';
import React, { useRef, useState } from 'react';
import { useRecordView, viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  TextCell,
  textColumn,
} from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import { frozenText, sysText } from '../status';
import RoleAOEForm, { type ModalType } from './aoeform';
import RoleConfigModal from './component/roleconfig';
import RoleModuleModal from './component/rolemodule';
import RoleUserModal from './component/roleuser';
import type { RoleItem } from './data.d';
import { deleteRoles, getRole, lockRoles, queryRoles } from './service';

type AuthOperate = '' | 'Module' | 'User' | 'Config';

/**
 * 识别受保护角色。
 * 检查角色的系统标记以限制可执行操作。
 */
const isSystemRole = (record: RoleItem) =>
  record.code === '9999' || record.frozen === 9999 || record.status === '9999';

/**
 * 核对角色操作资格。
 * 结合角色保护状态与动作权限决定操作是否可用。
 */
const canOperateRole = (record: RoleItem) => !isSystemRole(record);

/**
 * 管理角色列表。
 * 协调角色查询、基本资料和各类授权入口。
 */
const SysRolePage: React.FC = () => {
  const canAction = useMenuAccess('/sys/role');
  const intl = useIntl();
  const view = useRecordView<RoleItem>();

  /**
   * 查看角色。
   * 按选中记录展示只读资料。
   */
  const handleView = (record: RoleItem) => {
    // 无权读取角色时不开启详情。
    if (!canAction('read')) return;
    setCurrentItem({ id: record.id });
    setModalType('view');
    void view.read(record.id, async () => {
      // 发起角色详情请求前检查读取权限。
      if (!canAction('read')) throw new Error('无权限');
      const res = await getRole(record.id);

      // 详情返回时拒绝已撤销的授权。
      if (!canAction('read')) throw new Error('权限已变更');
      return res;
    });
  };
  const { message: msg, modal } = App.useApp();
  const actionRef = useRef<ActionType | undefined>(undefined);
  const [searchForm] = Form.useForm<{
    // 角色名称。
    name?: string;
    // 角色编码。
    code?: string;
  }>();

  const [modalType, setModalType] = useState<ModalType>('');
  const [authOperate, setAuthOperate] = useState<AuthOperate>('');
  const [currentItem, setCurrentItem] = useState<Partial<RoleItem>>({});
  const [roleId, setRoleId] = useState<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [query, setQuery] = useState<Record<string, unknown>>({});

  /**
   * 刷新角色列表。
   * 在操作结束后重新读取角色数据。
   */
  const refresh = () => actionRef.current?.reload();

  /**
   * 新增角色。
   * 打开空白角色表单以配置基本信息和数据范围。
   */
  const handleAdd = () => {
    // 无新增权限时不打开角色表单。
    if (!canAction('create')) return;
    view.close();
    setCurrentItem({});
    setModalType('create');
  };

  /**
   * 编辑角色。
   * 使用所选记录回填编辑窗口。
   */
  const handleEdit = (record: RoleItem) => {
    // 无更新权限时不进入编辑模式。
    if (!canAction('update')) return;
    setCurrentItem({ id: record.id });
    setModalType('edit');
    void view.read(record.id, async () => {
      // 获取编辑资料前核对角色权限。
      if (!canAction('update')) throw new Error('无权限');
      const res = await getRole(record.id);

      // 回填角色表单前复核更新资格。
      if (!canAction('update')) throw new Error('权限已变更');
      return res;
    });
  };

  /**
   * 删除角色。
   * 根据选中的记录标识处理删除。
   */
  const handleDelete = async (record: RoleItem) => {
    // 无删除权限时不发送请求。
    if (!canAction('delete')) return;
    const res = await deleteRoles([record.id]);

    // 成功后提示角色已删除并刷新。
    if (res.success) {
      msg.success(sysText(intl, 'pages.sys.message.deleteSuccess', '删除成功'));
      refresh();
    }
  };

  /**
   * 确认删除角色。
   * 在用户确认后再移除选中的角色。
   */
  const confirmDelete = (record: RoleItem) => {
    // 无删除权限时不显示删除确认。
    if (!canAction('delete')) return;

    // 保护不可操作的角色免受删除。
    if (!canOperateRole(record)) return;
    modal.confirm({
      title: sysText(intl, 'pages.sys.action.deleteConfirm', '确定要删除吗？'),
      centered: true,
      okText: sysText(intl, 'pages.sys.action.confirm', '确定'),
      cancelText: sysText(intl, 'pages.sys.action.cancel', '取消'),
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
      title: sysText(
        intl,
        'pages.sys.action.deleteSelectedConfirm',
        '确定要删除选中的条目吗?',
      ),
      centered: true,
      okText: sysText(intl, 'pages.sys.action.confirm', '确定'),
      cancelText: sysText(intl, 'pages.sys.action.cancel', '取消'),
      okButtonProps: { danger: true },
      onOk: handleBatchDelete,
    });
  };

  /**
   * 删除多条记录。
   * 对勾选的记录执行批量删除。
   */
  const handleBatchDelete = async () => {
    // 批量删除前再次核对资源权限。
    if (!canAction('delete')) return;

    // 未选择角色时跳过删除。
    if (selectedRowKeys.length === 0) return;
    const res = await deleteRoles(selectedRowKeys);

    // 删除成功后清除选项并刷新角色列表。
    if (res.success) {
      msg.success(sysText(intl, 'pages.sys.message.deleteSuccess', '删除成功'));
      setSelectedRowKeys([]);
      refresh();
    }
  };

  /**
   * 切换锁定状态。
   * 按记录当前状态选择锁定或解锁。
   */
  const handleLockSwitch = async (frozen: 0 | 1) => {
    // 未获冻结权限时不改变角色状态。
    if (!canAction('freeze')) return;

    // 没有选中角色时不发送状态更新。
    if (selectedRowKeys.length === 0) return;
    const res = await lockRoles(selectedRowKeys, frozen);

    // 成功后重新获取角色锁定状态。
    if (res.success) {
      setSelectedRowKeys([]);
      refresh();
    }
  };

  /**
   * 查询当前列表。
   * 根据表单条件刷新匹配记录。
   */
  const handleSearch = async () => {
    // 仅允许有列表权限的用户查询角色。
    if (!canAction('list')) return;
    const values = await searchForm.validateFields();
    setQuery({ ...values });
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
   * 分派角色操作。
   * 按动作类型将目标角色交给对应窗口处理。
   */
  const handleAction = (record: RoleItem, op: AuthOperate) => {
    // 禁止对受保护角色操作，并校验对应的授权资格。
    if (
      !canOperateRole(record) ||
      (op !== 'Config' &&
        !canAction(op === 'Module' ? 'grantResource' : 'grantUser'))
    )
      return;
    setRoleId(record.id);
    setAuthOperate(op);
  };

  const columns: ProColumns<RoleItem>[] = [
    {
      ...textColumn<RoleItem>(
        sysText(intl, 'pages.sys.role.name', '角色名称'),
        'name',
        180,
      ),
    },
    {
      ...textColumn<RoleItem>(
        sysText(intl, 'pages.sys.role.code', '角色编码'),
        'code',
        180,
      ),
    },
    {
      ...textColumn<RoleItem>(
        sysText(intl, 'pages.sys.role.remark', '角色描述'),
        'remark',
        260,
      ),
    },
    {
      title: sysText(intl, 'pages.sys.column.locked', '是否锁定'),
      dataIndex: 'frozen',
      width: 110,
      align: 'center',
      ellipsis: { showTitle: false },
      search: false,
      render: (_, record) => (
        <TextCell text={frozenText(intl, record.frozen)} />
      ),
    },
    {
      title: sysText(intl, 'pages.sys.role.moduleAuth', '模块授权'),
      ...actionColumn(140),
      search: false,
      render: (_, record) => (
        <React.Fragment>
          {canAction('grantResource') && (
            <Button
              type="link"
              disabled={!canOperateRole(record) || !canAction('grantResource')}
              onClick={() => handleAction(record, 'Module')}
            >
              {sysText(intl, 'pages.sys.role.moduleAuth', '模块授权')}
            </Button>
          )}
        </React.Fragment>
      ),
    },
    {
      title: sysText(intl, 'pages.sys.role.userAuth', '用户授权'),
      ...actionColumn(140),
      search: false,
      render: (_, record) => (
        <React.Fragment>
          {canAction('grantUser') && (
            <Button
              type="link"
              disabled={!canOperateRole(record) || !canAction('grantUser')}
              onClick={() => handleAction(record, 'User')}
            >
              {sysText(intl, 'pages.sys.role.userAuth', '用户授权')}
            </Button>
          )}
        </React.Fragment>
      ),
    },
    {
      title: sysText(intl, 'pages.sys.role.configAuth', '配置授权'),
      ...actionColumn(140),
      search: false,
      render: (_, record) => (
        <Button
          type="link"
          disabled={!canOperateRole(record)}
          onClick={() => handleAction(record, 'Config')}
        >
          {sysText(intl, 'pages.sys.role.configAuth', '配置授权')}
        </Button>
      ),
    },
    {
      title: sysText(intl, 'pages.searchTable.titleOption', '操作'),
      ...actionColumn(220),
      search: false,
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
          {canAction('update') && (
            <a
              className={clsx({
                'eva-link-disabled':
                  !canOperateRole(record) || !canAction('update'),
              })}
              onClick={() => {
                // 同时满足可操作状态和编辑权限才能修改。
                if (canOperateRole(record) && canAction('update'))
                  handleEdit(record);
              }}
            >
              {sysText(intl, 'pages.sys.action.edit', '编辑')}
            </a>
          )}
          <Divider type="vertical" />
          {canAction('delete') && (
            <a
              className={clsx('eva-delete-link', {
                'eva-link-disabled': !canOperateRole(record),
                'eva-delete-link-disabled': !canOperateRole(record),
              })}
              onClick={() => confirmDelete(record)}
            >
              {sysText(intl, 'pages.sys.action.delete', '删除')}
            </a>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <PageContainer
      className="eva-list-page"
      header={{ title: false, subTitle: false }}
      title={sysText(intl, 'pages.sys.role.title', '角色管理')}
      subTitle={sysText(
        intl,
        'pages.sys.role.subtitle',
        '系统用户角色权限管理维护',
      )}
    >
      <div className="eva-ribbon">
        <div>
          {selectedRowKeys.length > 0 && (
            <>
              {canAction('delete') && (
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  disabled={!canAction('delete')}
                  onClick={confirmBatchDelete}
                >
                  {sysText(intl, 'pages.sys.role.delete', '删除角色')}
                </Button>
              )}
              <Divider type="vertical" />
              {canAction('freeze') && (
                <Button
                  icon={<LockOutlined />}
                  disabled={!canAction('freeze')}
                  onClick={() => handleLockSwitch(1)}
                >
                  {sysText(intl, 'pages.sys.role.disable', '停用角色')}
                </Button>
              )}
              <Divider type="vertical" />
              {canAction('freeze') && (
                <Button
                  icon={<UnlockOutlined />}
                  disabled={!canAction('freeze')}
                  onClick={() => handleLockSwitch(0)}
                >
                  {sysText(intl, 'pages.sys.role.enable', '启用角色')}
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
            <Form.Item
              label={sysText(intl, 'pages.sys.role.name', '角色名称')}
              name="name"
            >
              <Input allowClear />
            </Form.Item>
            <Form.Item
              label={sysText(intl, 'pages.sys.role.code', '角色编码')}
              name="code"
            >
              <Input allowClear />
            </Form.Item>
            <Form.Item>
              {canAction('list') && (
                <Button type="primary" htmlType="submit">
                  {sysText(intl, 'pages.sys.action.query', '查询')}
                </Button>
              )}
              <Divider type="vertical" />
              {canAction('list') && (
                <Button htmlType="button" onClick={handleReset}>
                  {sysText(intl, 'pages.sys.action.reset', '重置')}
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
                {sysText(intl, 'pages.sys.role.selected', '已选择')}{' '}
                <a style={{ fontWeight: 600 }}>{selectedRowKeys.length}</a>{' '}
                {sysText(intl, 'pages.sys.role.item', '项')}
                <a
                  style={{ marginLeft: 24 }}
                  onClick={() => setSelectedRowKeys([])}
                >
                  {sysText(intl, 'pages.sys.action.clearSelected', '清空选择')}
                </a>
              </div>
            }
          />
        </div>
      )}

      <div className="eva-body">
        <ProTable<RoleItem>
          className="eva-page-pro-table"
          tableClassName="eva-page-table"
          scroll={{ x: 1440, y: '100%' }}
          headerTitle={
            canAction('create') && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                disabled={!canAction('create')}
                onClick={handleAdd}
              >
                {sysText(intl, 'pages.sys.role.add', '新增角色')}
              </Button>
            )
          }
          defaultSize="small"
          actionRef={actionRef}
          columns={columns}
          rowKey="id"
          search={false}
          bordered
          params={query}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys.map(String)),
            getCheckboxProps: (record) => ({
              disabled: isSystemRole(record),
            }),
          }}
          rowClassName={(record) =>
            clsx({
              'eva-locked': record.frozen === 1 && !isSystemRole(record),
              'eva-readonly': isSystemRole(record),
            })
          }
          onRow={(record) => viewRow(() => handleView(record))}
          request={async (params) => {
            // 未获列表权限时不请求角色。
            if (!canAction('list'))
              return { data: [], total: 0, success: false };
            const res = await queryRoles({ ...query, ...params });
            const list = res?.data?.list ?? [];

            // 授权失效后不回填角色列表。
            if (!canAction('list'))
              return { data: [], total: 0, success: false };
            return {
              data: list,
              total: res?.data?.total ?? res?.total ?? list.length,
              success: res?.success ?? true,
            };
          }}
        />
      </div>

      {modalType !== '' && (
        <RoleAOEForm
          key={`${modalType}:${currentItem.id ?? 'create'}`}
          modalType={modalType}
          setModalType={(type) => {
            view.close();
            setModalType(type);
          }}
          currentItem={
            modalType !== 'create' ? (view.data ?? currentItem) : currentItem
          }
          detailsLoading={modalType !== 'create' && view.loading}
          detailsError={modalType !== 'create' ? view.error : undefined}
          onSuccess={refresh}
        />
      )}
      <RoleModuleModal
        open={authOperate === 'Module' && canAction('grantResource')}
        roleId={roleId}
        onClose={() => {
          setAuthOperate('');
          setRoleId(null);
        }}
        onSuccess={refresh}
      />
      <RoleUserModal
        open={authOperate === 'User' && canAction('grantUser')}
        roleId={roleId}
        onClose={() => {
          setAuthOperate('');
          setRoleId(null);
        }}
        onSuccess={refresh}
      />
      <RoleConfigModal
        open={authOperate === 'Config'}
        onClose={() => setAuthOperate('')}
      />
    </PageContainer>
  );
};

export default SysRolePage;
