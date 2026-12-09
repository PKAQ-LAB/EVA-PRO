import {
  Alert,
  App,
  Button,
  Modal,
  Spin,
  Transfer,
  type TransferProps,
} from 'antd';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import useMenuAccess from '@/utils/useMenuAccess';
import type { AccountItem, RoleItem } from './data.d';
import { grantAccountRoles } from './service';

export interface RoleModalProps {
  // 窗口是否打开。
  open: boolean;
  // 本次操作的目标标识。
  targetId: string;
  // 关闭当前窗口的回调。
  onClose: () => void;
  // 候选角色集合。
  roles: RoleItem[];
  // 当前操作的记录。
  currentItem: AccountItem | null;
  // 是否正在读取详情。
  detailsLoading?: boolean;
  // 详情读取失败信息。
  detailsError?: string;
  // 重试读取详情的回调。
  onRetryDetails?: () => void;
  // 是否正在加载角色。
  rolesLoading?: boolean;
  // 角色加载失败信息。
  rolesError?: boolean;
  // 重新读取角色的回调。
  onRetryRoles?: () => void;
}

interface TransferRecord {
  // 条目的唯一键。
  key: string;
  // 展示标题。
  title: string;
  // 记录描述。
  description: string;
}

/**
 * 管理用户角色授权。
 * 回显已有角色并收集最终选中集合。
 */
const RoleModal: React.FC<RoleModalProps> = ({
  open,
  targetId,
  onClose,
  roles,
  currentItem,
  detailsLoading = false,
  detailsError,
  onRetryDetails,
  rolesLoading = false,
  rolesError = false,
  onRetryRoles,
}) => {
  const canAction = useMenuAccess('/sys/account');
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectionReady, setSelectionReady] = useState(false);
  const initialized = useRef(false);
  const session = useRef(0);
  const savingRef = useRef(false);
  useLayoutEffect(() => {
    session.current += 1;
    initialized.current = false;
    savingRef.current = false;
    setSaving(false);
    setSelectionReady(false);
    setSelectedRoles([]);
    return () => {
      session.current += 1;
    };
  }, [open, targetId]);
  useEffect(() => {
    // 用户详情就绪后才回填角色选择。
    if (
      !open ||
      detailsLoading ||
      detailsError ||
      currentItem?.id !== targetId ||
      initialized.current
    )
      return;
    // 同一目标只初始化一次，候选刷新或迟到的详情对象不得覆盖用户已改的勾选。
    initialized.current = true;
    setSelectedRoles(currentItem?.roles?.map((role) => role.id) ?? []);
    setSelectionReady(true);
  }, [open, targetId, currentItem, detailsLoading, detailsError]);
  const unavailable =
    !open ||
    !targetId ||
    detailsLoading ||
    Boolean(detailsError) ||
    rolesLoading ||
    rolesError ||
    !selectionReady ||
    currentItem?.id !== targetId ||
    currentItem?.frozen === 1 ||
    currentItem?.frozen === 9999;

  const dataSource: TransferRecord[] = roles.map((r) => ({
    key: r.id,
    title: r.name,
    description: r.name,
  }));

  /**
   * 保存用户角色授权。
   * 仅在当前目标和已有授权均已就绪时提交选中集合。
   */
  const handleSubmit = async () => {
    // 提交前确认仍有分配角色的资格。
    if (!canAction('grantRole')) return;

    // 角色不可用或正在提交时禁止保存。
    if (unavailable || savingRef.current) return;
    const request = session.current;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await grantAccountRoles(
        targetId,
        selectedRoles.map((id) => ({ id })),
      );

      // 忽略已关闭窗口或权限变更后的授权响应。
      if (request !== session.current || !canAction('grantRole')) return;

      // 授权成功后通知外层刷新。
      if (res.success) {
        message.success('授权成功');
        onClose();
      } else message.error('授权失败，请重试');
    } catch {
      // 仅向仍打开的授权窗口报告失败。
      if (request === session.current) message.error('授权失败，请重试');
    } finally {
      // 旧请求不得解除新窗口的提交保护。
      if (request === session.current) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  };

  /**
   * 调整用户角色。
   * 将穿梭框右侧的角色标识保存为本次授权选择。
   */
  const onChange: TransferProps['onChange'] = (nextTargetKeys) => {
    // 提交过程中不接受角色勾选变更。
    if (unavailable || savingRef.current) return;
    setSelectedRoles(nextTargetKeys.map(String));
  };

  return (
    <Modal
      open={open && canAction('grantRole')}
      title="选择授权角色"
      okText="确定"
      cancelText="关闭"
      maskClosable={false}
      width="45%"
      centered
      confirmLoading={saving}
      okButtonProps={{
        disabled: !canAction('grantRole') || unavailable || saving,
      }}
      cancelButtonProps={{ disabled: saving }}
      closable={!saving}
      keyboard={!saving}
      onOk={handleSubmit}
      onCancel={() => {
        // 授权保存期间禁止关闭窗口。
        if (!savingRef.current) onClose();
      }}
      styles={{ body: { height: 456, padding: 0, overflowY: 'auto' } }}
    >
      {detailsError && (
        <Alert
          className="eva-view-notice"
          type="error"
          showIcon
          title={detailsError}
          action={<Button onClick={onRetryDetails}>重试用户角色</Button>}
        />
      )}
      {rolesError && (
        <Alert
          className="eva-view-notice"
          type="error"
          showIcon
          title="角色列表加载失败"
          action={<Button onClick={onRetryRoles}>重试候选角色</Button>}
        />
      )}
      {(detailsLoading ||
        rolesLoading ||
        (!selectionReady && !detailsError && !rolesError)) && (
        <Spin description="加载中...">
          <div style={{ minHeight: 100 }} />
        </Spin>
      )}
      {selectionReady &&
        !detailsLoading &&
        !detailsError &&
        !rolesLoading &&
        !rolesError && (
          <Transfer<TransferRecord>
            disabled={unavailable || saving}
            style={{
              height: '100%',
              width: '100%',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
            }}
            render={(item) => item.title}
            listStyle={{ width: '45%', height: '90%' }}
            dataSource={dataSource}
            targetKeys={selectedRoles}
            onChange={onChange}
            titles={['可选角色', '已选角色']}
          />
        )}
    </Modal>
  );
};

export default RoleModal;
