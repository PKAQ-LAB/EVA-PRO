import { Checkbox, Modal, Table, type TableColumnsType } from 'antd';
import React, { useEffect, useState } from 'react';
import { TextCell, textColumn } from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import type { RoleModuleNode } from '../data.d';
import { listRoleModules, saveRoleModules } from '../service';

export interface RoleModuleProps {
  // 窗口是否打开。
  open: boolean;
  // 授权目标角色标识。
  roleId: string | null;
  // 关闭当前窗口的回调。
  onClose: () => void;
  // 操作成功后的通知。
  onSuccess: () => void;
}

/**
 * 分配角色模块与资源。
 * 联动模块树和选中模块的资源列表。
 */
const RoleModuleModal: React.FC<RoleModuleProps> = ({
  open,
  roleId,
  onClose,
  onSuccess,
}) => {
  const canAction = useMenuAccess('/sys/role');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [records, setRecords] = useState<RoleModuleNode[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [checkedResource, setCheckedResource] = useState<
    Record<string, string[]>
  >({});

  useEffect(() => {
    let active = true;

    // 仅在授权窗口可用时加载模块资源。
    if (!open || !canAction('grantResource')) return;

    // 没有目标角色时清空原有勾选。
    if (!roleId) {
      setChecked([]);
      setRecords([]);
      setCheckedResource({});
      return;
    }
    setLoading(true);
    setLoadError(false);
    listRoleModules(roleId)
      .then((res) => {
        // 忽略已关闭或权限已撤销的授权结果。
        if (!active || !canAction('grantResource')) return;

        // 资源读取失败时不要回显旧配置。
        if (res.success !== true) throw new Error('资源读取失败');
        setRecords(res?.data?.modules ?? []);
        setChecked(res?.data?.checked ?? []);
        setCheckedResource(res?.data?.checkedResource ?? {});
      })
      .catch(() => {
        // 仅向仍在使用的窗口报告加载失败。
        if (active) setLoadError(true);
      })
      .finally(() => {
        // 只结束当前授权窗口的加载状态。
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, roleId, canAction]);

  /**
   * 保存模块资源授权。
   * 仅在当前目标和已有授权均已就绪时提交选中集合。
   */
  const handleSubmit = async () => {
    // 提交前检查资源分配权限。
    if (!canAction('grantResource')) return;

    // 缺少角色或授权资料未就绪时禁止覆盖。
    if (!roleId || loading || loadError) return;
    const modules = checked.map((id) => ({ moduleId: id }));
    const res = await saveRoleModules(roleId, modules, checkedResource);

    // 保存后仍具备权限才关闭窗口并刷新。
    if (res.success && canAction('grantResource')) {
      onClose();
      onSuccess();
    }
  };

  // 行选：勾选模块时自动选第一个资源
  /**
   * 联动模块与资源勾选。
   * 首次勾选时默认选中首项资源，取消模块时清空其资源。
   */
  const handleSelectRow = (record: RoleModuleNode, isSelected: boolean) => {
    setCheckedResource((prev) => {
      const next = { ...prev };

      // 首次勾选模块时准备对应资源集合。
      if (
        isSelected &&
        record.resources &&
        (!next[record.id] || next[record.id].length < 1)
      ) {
        next[record.id] = record.resources[0]?.id
          ? [record.resources[0].id]
          : [];
      }

      // 取消模块选择时同步清空所属资源。
      if (!isSelected) {
        next[record.id] = [];
      }
      return next;
    });
  };

  // 改资源勾选
  /**
   * 修改资源勾选。
   * 同步资源选择与所属模块的授权状态。
   */
  const handleResourceClick = (resourceIds: string[], moduleId: string) => {
    setCheckedResource((prev) => ({ ...prev, [moduleId]: resourceIds }));
    setChecked((prev) =>
      resourceIds.length === 0
        ? prev.filter((id) => id !== moduleId)
        : prev.includes(moduleId)
          ? prev
          : [...prev, moduleId],
    );
  };

  const columns: TableColumnsType<RoleModuleNode> = [
    {
      ...textColumn<RoleModuleNode>('模块名称', 'name', 260),
      onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    },
    {
      title: '资源权限',
      align: 'left',
      dataIndex: 'resources',
      render: (_, record) => {
        const options = (record.resources ?? []).map((r) => ({
          label: <TextCell text={r.resourceDesc} maxWidth={260} />,
          style: { maxWidth: '100%' },
          value: r.id,
        }));
        return (
          <Checkbox.Group
            style={{ display: 'flex', flexWrap: 'wrap', minWidth: 0 }}
            options={options}
            value={checkedResource[record.id] ?? []}
            onChange={(vals) =>
              handleResourceClick(vals.map(String), record.id)
            }
          />
        );
      },
    },
  ];

  return (
    <Modal
      open={open && canAction('grantResource')}
      maskClosable={false}
      title="选择授权模块"
      okText="确定"
      cancelText="关闭"
      width={860}
      centered
      okButtonProps={{
        disabled: loading || loadError || !canAction('grantResource'),
        style: !canAction('grantResource') ? { display: 'none' } : undefined,
      }}
      onOk={handleSubmit}
      onCancel={onClose}
      destroyOnHidden
      styles={{ body: { height: 456, padding: 0, overflowY: 'auto' } }}
    >
      {records.length > 0 ? (
        <Table<RoleModuleNode>
          size="small"
          loading={loading}
          style={{ height: 456, maxHeight: 456 }}
          columns={columns}
          dataSource={records}
          pagination={false}
          scroll={{ x: 720 }}
          rowKey="id"
          rowSelection={{
            selectedRowKeys: checked,
            onSelect: (record, isSelected) =>
              handleSelectRow(record, isSelected),
            onChange: (keys) => setChecked(keys.map(String)),
          }}
          expandable={{ defaultExpandAllRows: true }}
        />
      ) : null}
    </Modal>
  );
};

export default RoleModuleModal;
