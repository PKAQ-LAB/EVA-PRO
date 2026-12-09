import { Alert, Button, Skeleton, Table } from 'antd';
import { useState } from 'react';
import { viewRow } from '@/components/RecordView';
import { textColumn } from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import type { AccountRoleRef, RoleItem } from './data.d';
import RoleModulesView from './rolemodulesview';

interface RoleListProps {
  // 当前取值。
  value?: AccountRoleRef[];
  // 取值变化通知。
  onChange?: (roles: AccountRoleRef[]) => void;
  // 候选角色集合。
  roles: RoleItem[];
  // 是否正在加载。
  loading?: boolean;
  // 当前捕获的错误。
  error?: boolean;
  // 是否禁止交互。
  disabled?: boolean;
  // 是否只允许查看。
  readOnly?: boolean;
  // 基础选项读取失败信息。
  metadataError?: string;
  // 重新加载基础选项的入口。
  onRetryMetadata?: () => void;
  // 重试当前请求的入口。
  onRetry?: () => void;
}

/**
 * 展示可选或已授角色。
 * 根据表单模式控制选择行为并支持双击查看授权。
 */
export default function RoleList({
  value = [],
  onChange,
  roles,
  loading,
  error,
  disabled,
  readOnly = false,
  metadataError,
  onRetryMetadata,
  onRetry,
}: RoleListProps) {
  const canAction = useMenuAccess('/sys/role');
  const [previewRole, setPreviewRole] = useState<RoleItem | null>(null);

  /**
   * 查看角色的模块范围。
   * 使用所选角色标识打开只读授权树。
   */
  const showRole = (role: RoleItem) => {
    // 角色未加载完或无详情权限时不打开授权树。
    if (loading || !canAction('read')) return;
    setPreviewRole((current) =>
      current?.id === role.id ? current : { id: role.id, name: role.name },
    );
  };
  return (
    <>
      <Table<RoleItem>
        scroll={{ x: readOnly ? 430 : 360 }}
        aria-label="角色授权列表"
        size="small"
        rowKey="id"
        loading={loading}
        dataSource={loading || error ? [] : roles}
        pagination={false}
        title={
          error || metadataError
            ? () => (
                <Alert
                  className="eva-view-notice"
                  type="error"
                  showIcon
                  title={error ? '角色列表加载失败' : metadataError}
                  action={
                    error || onRetryMetadata ? (
                      <Button
                        htmlType="button"
                        disabled={false}
                        onClick={error ? onRetry : onRetryMetadata}
                      >
                        {error ? '重试' : '重试角色'}
                      </Button>
                    ) : undefined
                  }
                />
              )
            : undefined
        }
        locale={{
          emptyText: loading ? (
            <div>
              <span role="status">加载中...</span>
              <div aria-hidden="true">
                <Skeleton active title={false} paragraph={{ rows: 3 }} />
              </div>
            </div>
          ) : error || metadataError ? (
            <span />
          ) : readOnly ? (
            '暂无已分配角色'
          ) : (
            '暂无可选角色'
          ),
        }}
        columns={[
          {
            title: '序号',
            width: 64,
            align: 'center',
            render: (_, _role, index) => index + 1,
          },
          {
            ...textColumn<RoleItem>('角色名称', 'name', 240),
            sorter: (left, right) =>
              left.name.localeCompare(right.name, 'zh-CN'),
          },
          ...(readOnly
            ? [
                {
                  title: '角色状态',
                  width: 100,
                  align: 'center' as const,
                  render: (_: unknown, role: RoleItem) =>
                    role.frozen === 1
                      ? '已锁定'
                      : role.frozen === 9999
                        ? '系统只读'
                        : role.frozen === 0
                          ? '未锁定'
                          : '—',
                },
              ]
            : []),
        ]}
        onRow={(role) => ({
          ...viewRow(() => showRole(role)),
          tabIndex: loading || !canAction('read') ? -1 : 0,
          onKeyDown: (event) => {
            // 只处理当前行的单次回车动作。
            if (
              event.key === 'Enter' &&
              !event.repeat &&
              event.target === event.currentTarget
            ) {
              event.preventDefault();
              showRole(role);
            }
          },
        })}
        rowSelection={
          readOnly
            ? undefined
            : {
                selectedRowKeys: value.map((role) => role.id),
                preserveSelectedRowKeys: true,
                onChange: (keys) => {
                  // 选择可用且角色已加载时才通知表单。
                  if (!disabled && !loading)
                    onChange?.(keys.map((id) => ({ id: String(id) })));
                },
                getCheckboxProps: (role) => ({
                  disabled: disabled || loading,
                  name: role.name,
                  'aria-label': `授权角色${role.name}`,
                }),
              }
        }
      />
      {previewRole && canAction('read') && (
        <RoleModulesView
          key={previewRole.id}
          role={previewRole}
          onClose={() => setPreviewRole(null)}
        />
      )}
    </>
  );
}
