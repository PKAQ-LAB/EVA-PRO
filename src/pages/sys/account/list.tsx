import { LockOutlined, UnlockOutlined } from '@ant-design/icons';
import {
  type ActionType,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import { useIntl } from '@umijs/max';
import { App, Button, Divider } from 'antd';
import clsx from 'clsx';
import React, { useImperativeHandle, useRef, useState } from 'react';
import { viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  TextCell,
  textColumn,
} from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import { frozenText } from '../status';
import type { AccountItem } from './data.d';
import {
  type AccountListResponse,
  deleteAccounts,
  lockAccounts,
  queryAccountList,
} from './service';

export interface AccountListHandle {
  // 重新获取列表的方法。
  refresh: () => void;
}

export interface AccountListProps {
  // 当前勾选的行标识。
  selectedRowKeys: string[];
  // 更新勾选行的方法。
  setSelectedRowKeys: (keys: string[]) => void;
  // 打开编辑窗口的回调。
  onEdit: (record: AccountItem) => void;
  // 打开只读详情的回调。
  onView: (record: AccountItem) => void;
  // 打开授权窗口的入口。
  onGrant: (record: AccountItem) => void;
  /** 受控刷新句柄，由父组件 ref 持有 */
  innerRef?: React.RefObject<AccountListHandle | null>;
  /** 父级搜索条件，外部触发刷新时也会一并带上 */
  query?: Record<string, unknown>;
}

/**
 * 展示用户列表。
 * 将查询结果、行选择和用户操作入口绑定到表格。
 */
const AccountList: React.FC<AccountListProps> = ({
  selectedRowKeys,
  setSelectedRowKeys,
  onEdit,
  onView,
  onGrant,
  innerRef,
  query,
}) => {
  const canAction = useMenuAccess('/sys/account');
  const intl = useIntl();

  /**
   * 查看用户。
   * 按选中记录展示只读资料。
   */
  const handleView = (record: AccountItem) => {
    // 记录有效且具备详情权限时打开查看窗口。
    if (record.id && canAction('read')) onView(record);
  };
  const { message: msg, modal } = App.useApp();
  const actionRef = React.useRef<ActionType | undefined>(undefined);
  const lockingRef = useRef(false);
  const [lockingId, setLockingId] = useState<string | null>(null);

  useImperativeHandle(
    innerRef,
    () => ({ refresh: () => actionRef.current?.reload() }),
    [],
  );

  /**
   * 删除用户。
   * 根据选中的记录标识处理删除。
   */
  const handleDelete = async (record: AccountItem) => {
    // 无删除权限时保留当前用户。
    if (!canAction('delete')) return;

    // 缺失用户标识时不执行删除。
    if (!record.id) return;
    const res = await deleteAccounts([record.id]);

    // 删除成功后通知用户并刷新表格。
    if (res.success) {
      msg.success('删除成功');
      actionRef.current?.reload();
    }
  };

  /**
   * 确认删除用户。
   * 在用户确认后再移除选中的用户。
   */
  const confirmDelete = (record: AccountItem) => {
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
   * 编辑用户。
   * 使用所选记录回填编辑窗口。
   */
  const handleEdit = async (record: AccountItem) => {
    // 未授予编辑权限时不进入修改窗口。
    if (!canAction('update')) return;

    // 只读或已锁定的用户不可修改。
    if (record.frozen === 9999 || record.frozen === 1) return;

    // 无法定位用户时提示记录信息不完整。
    if (!record.id) {
      modal.warning({ title: '提示', content: '没有选择记录' });
      return;
    }
    onEdit(record);
  };

  /**
   * 分配用户角色。
   * 打开当前账号的角色授权入口。
   */
  const handleGrant = async (record: AccountItem) => {
    // 没有授权权限时不打开角色配置。
    if (!canAction('grantRole')) return;

    // 只读或锁定账号不能调整角色。
    if (record.frozen === 9999 || record.frozen === 1) return;

    // 必须明确角色授权的目标用户。
    if (!record.id) return;
    onGrant(record);
  };

  /**
   * 调整账号锁定状态。
   * 将当前行交给用户状态切换逻辑。
   */
  const handleLock = async (record: AccountItem) => {
    // 未获锁定权限时终止操作。
    if (!canAction('freeze')) return;

    // 排除只读、无标识或正在切换状态的用户。
    if (!record.id || record.frozen === 9999 || lockingRef.current) return;
    lockingRef.current = true;
    setLockingId(record.id);
    const unlock = record.frozen === 1;
    try {
      // 现有接口按账号切换锁定状态，单行操作仅传当前账号ID。
      const res = await lockAccounts([record.id], unlock ? '0000' : '0001');

      // 成功后根据目标状态提示锁定或解锁结果。
      if (res.success) {
        msg.success(unlock ? '解锁成功' : '锁定成功');
        actionRef.current?.reload();
      } else {
        msg.error(res.message ?? '操作失败，请重试');
      }
    } catch {
      msg.error('操作失败，请重试');
    } finally {
      lockingRef.current = false;
      setLockingId(null);
    }
  };

  const columns: ProColumns<AccountItem>[] = [
    textColumn<AccountItem>('姓名', 'name', 140),
    textColumn<AccountItem>('账号', 'account', 180),
    { ...textColumn<AccountItem>('所属部门', 'deptName', 220), search: false },
    textColumn<AccountItem>('手机', 'tel', 160),
    {
      title: '账号状态',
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
      title: '操作',
      ...actionColumn(400),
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
          {record.frozen !== 9999 && (
            <div onDoubleClick={(event) => event.stopPropagation()}>
              {canAction('freeze') && (
                <Button
                  type="link"
                  size="small"
                  icon={
                    record.frozen === 1 ? <UnlockOutlined /> : <LockOutlined />
                  }
                  loading={lockingId === record.id}
                  disabled={!canAction('freeze') || lockingId !== null}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleLock(record);
                  }}
                >
                  {record.frozen === 1 ? '解锁' : '锁定'}
                </Button>
              )}
              {record.frozen !== 1 && (
                <>
                  <Divider type="vertical" />
                  {canAction('grantRole') && (
                    <Button
                      type="link"
                      size="small"
                      disabled={!canAction('grantRole')}
                      onClick={() => handleGrant(record)}
                    >
                      角色授权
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
                  <Divider type="vertical" />
                  {canAction('delete') && (
                    <Button
                      type="link"
                      size="small"
                      disabled={!canAction('delete')}
                      className="eva-delete-link"
                      onClick={() => confirmDelete(record)}
                    >
                      删除
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <ProTable<AccountItem>
      className="eva-page-pro-table"
      tableClassName="eva-page-table"
      scroll={{ x: 1260, y: '100%' }}
      defaultSize="small"
      actionRef={actionRef}
      columns={columns}
      rowKey="id"
      search={false}
      params={query}
      rowSelection={{
        selectedRowKeys,
        onChange: (keys) => setSelectedRowKeys(keys.map(String)),
        getCheckboxProps: (record) => ({
          disabled: record.frozen === 9999 || record.frozen === 1,
          name: record.name,
        }),
      }}
      rowClassName={(record) =>
        clsx({
          'eva-locked': record.frozen === 1,
          'eva-readonly': record.frozen === 9999,
        })
      }
      onRow={(record) => viewRow(() => handleView(record))}
      request={async (params) => {
        // 列表无权读取时跳过用户查询。
        if (!canAction('list')) return { data: [], total: 0, success: false };
        const res: AccountListResponse = await queryAccountList({
          ...query,
          ...params,
        });

        // 权限被撤回时清空查询结果。
        if (!canAction('list')) return { data: [], total: 0, success: false };
        return {
          data: res?.data ?? [],
          total: res?.total ?? 0,
          success: res?.success ?? true,
        };
      }}
    />
  );
};

export default AccountList;
