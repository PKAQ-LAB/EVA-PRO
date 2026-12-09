import {
  Card,
  Col,
  Modal,
  Row,
  Table,
  type TableColumnsType,
  Tree,
} from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import { textColumn } from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import { queryOrgs } from '../../organization/service';
import type { RoleUserItem } from '../data.d';
import { listRoleUsers, saveRoleUsers } from '../service';

export interface RoleUserProps {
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
 * 分配角色用户。
 * 按部门加载人员并回显已授权用户。
 */
const RoleUserModal: React.FC<RoleUserProps> = ({
  open,
  roleId,
  onClose,
  onSuccess,
}) => {
  const canAction = useMenuAccess('/sys/role');
  const requestId = useRef(0);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<RoleUserItem[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [orgs, setOrgs] = useState<unknown[]>([]);

  useEffect(() => {
    const request = ++requestId.current;
    setReady(false);
    setRecords([]);
    setChecked([]);

    // 打开有效角色授权窗口后再请求用户。
    if (!open || !roleId || !canAction('grantUser')) return;
    queryOrgs()
      .then((res) => {
        // 只将最新部门信息交给仍有权限的角色窗口。
        if (
          request === requestId.current &&
          canAction('grantUser') &&
          res.success
        )
          setOrgs(res.data ?? []);
      })
      .catch(() => {});
    void loadUsers(roleId, undefined, request);
    return () => {
      requestId.current += 1;
    };
  }, [open, roleId, canAction]);

  /**
   * 加载部门用户。
   * 根据当前筛选范围更新候选用户列表。
   */
  const loadUsers = async (
    id: string,
    deptId?: string,
    request = ++requestId.current,
  ) => {
    setReady(false);
    try {
      const res = await listRoleUsers(id, deptId);

      // 忽略过期或无权接收的人员结果。
      if (request !== requestId.current || !canAction('grantUser')) return;

      // 授权查询异常时禁止带空集合保存。
      if (res.success !== true) throw new Error('授权用户读取失败');
      setRecords(res.data?.users ?? []);
      setChecked(res.data?.checked ?? []);
      setReady(true);
    } catch {
      // 读取失败后撤销当前窗口的就绪状态。
      if (request === requestId.current) setReady(false);
    }
  };

  /**
   * 按部门筛选用户。
   * 用树节点标识更新用户列表的查询范围。
   */
  const handleTreeSelect = async (selectedKeys: React.Key[]) => {
    // 必须具备目标角色和人员授权权限。
    if (!roleId || !canAction('grantUser')) return;
    await loadUsers(roleId, selectedKeys[0]?.toString());
  };

  /**
   * 保存角色用户授权。
   * 仅在当前目标和已有授权均已就绪时提交选中集合。
   */
  const handleSubmit = async () => {
    // 提交前再次核对分配人员资格。
    if (!canAction('grantUser')) return;

    // 人员列表加载完毕后才允许提交。
    if (!roleId || !ready || loading) return;
    setLoading(true);
    try {
      const users = checked.map((id) => ({ userId: id }));
      const res = await saveRoleUsers(roleId, users);

      // 授权成功且权限仍有效时刷新外层列表。
      if (res.success && canAction('grantUser')) {
        onClose();
        onSuccess();
      }
    } finally {
      setLoading(false);
    }
  };

  const columns: TableColumnsType<RoleUserItem> = [
    textColumn<RoleUserItem>('姓名', 'name', 140),
    textColumn<RoleUserItem>('账号', 'account', 180),
    textColumn<RoleUserItem>('所属部门', 'deptName', 200),
    textColumn<RoleUserItem>('手机', 'tel', 160),
  ];

  return (
    <Modal
      confirmLoading={loading}
      maskClosable={false}
      open={open && canAction('grantUser')}
      title="选择授权用户"
      okText="保存"
      cancelText="关闭"
      centered
      okButtonProps={{
        disabled: !ready || loading || !canAction('grantUser'),
        style: !canAction('grantUser') ? { display: 'none' } : undefined,
      }}
      onOk={handleSubmit}
      onCancel={onClose}
      width="60%"
      destroyOnHidden
      styles={{ body: { overflow: 'auto', padding: 0 } }}
    >
      <Row>
        <Col span={6}>
          <Card title="所属部门" size="small">
            <Tree
              showLine
              blockNode
              onSelect={handleTreeSelect}
              treeData={orgs as never}
              fieldNames={{ title: 'name', key: 'id', children: 'children' }}
              style={{ height: 456, maxHeight: 456, overflowY: 'auto' }}
            />
          </Card>
        </Col>
        <Col span={18}>
          <Table<RoleUserItem>
            size="small"
            columns={columns}
            rowKey="id"
            rowSelection={{
              selectedRowKeys: checked,
              onChange: (keys) => setChecked(keys.map(String)),
            }}
            dataSource={records}
            scroll={{ x: 740, y: 466 }}
            pagination={false}
          />
        </Col>
      </Row>
    </Modal>
  );
};

export default RoleUserModal;
