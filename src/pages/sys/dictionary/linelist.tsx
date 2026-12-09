import { App, Button, Card, Divider, Table, type TableColumnsType } from 'antd';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  textColumn,
} from '@/components/TablePresentation';
import type { DictLine } from './data.d';
import LineAOEForm, { type LineModalType } from './lineaoeform';

export interface LineListProps {
  // 主记录下的明细集合。
  lines: DictLine[];
  // 更新明细集合的方法。
  setLines: (lines: DictLine[]) => void;
  /** '' / 'create' / 'edit' / 'view' — view 模式禁用编辑按钮 */
  operateType: string;
  // 检查操作是否仍属于当前窗口。
  isCurrent: () => boolean;
}

/**
 * 展示字典明细。
 * 将行操作限制在当前允许维护的明细范围内。
 */
const LineList: React.FC<LineListProps> = ({
  lines,
  setLines,
  operateType,
  isCurrent,
}) => {
  const { modal } = App.useApp();
  const [modalType, setModalType] = useState<LineModalType>('');
  const [editIndex, setEditIndex] = useState<number | ''>('');

  const isReadOnly = operateType === '' || operateType === 'view';
  const activeRef = useRef(false);
  const confirmationRef = useRef<ReturnType<typeof modal.confirm> | null>(null);
  useLayoutEffect(() => {
    activeRef.current = true;
    setModalType('');
    setEditIndex('');
    return () => {
      activeRef.current = false;
      confirmationRef.current?.destroy();
      confirmationRef.current = null;
    };
  }, [isCurrent]);

  /**
   * 检查字典明细写入资格。
   * 根据当前操作上下文判断能否修改字典明细。
   */
  const canWrite = () => activeRef.current && isCurrent() && !isReadOnly;

  /**
   * 新增字典明细。
   * 切换到新增模式，避免回填已有明细。
   */
  const handleAdd = () => {
    // 缺少写入资格时不添加明细。
    if (!canWrite()) return;
    setEditIndex('');
    setModalType('create');
  };

  /**
   * 编辑字典明细。
   * 用明细位置定位需要回填的记录。
   */
  const handleEdit = (index: number) => {
    // 禁止修改内置只读明细。
    if (!canWrite() || lines[index]?.frozen === 9999) return;
    setEditIndex(index);
    setModalType('edit');
  };

  /**
   * 查看字典明细。
   * 按当前行定位只读明细。
   */
  const handleView = (record: DictLine) => {
    // 组件失效后不再打开明细窗口。
    if (!activeRef.current) return;
    const index = lines.indexOf(record);

    // 未找到明细时停止查看。
    if (index < 0) return;
    setEditIndex(index);
    setModalType('view');
  };

  /**
   * 删除字典明细。
   * 在当前明细集合中移除目标行。
   */
  const handleDelete = (index: number) => {
    // 不允许删除只读或无权维护的明细。
    if (!canWrite() || lines[index]?.frozen === 9999) return;
    const next = [...lines];
    next.splice(index, 1);
    setLines(next);
  };

  /**
   * 确认删除字典明细。
   * 在用户确认后再移除选中的字典明细。
   */
  const confirmDelete = (index: number) => {
    // 删除确认前排除受保护的行。
    if (!canWrite() || lines[index]?.frozen === 9999) return;
    confirmationRef.current?.destroy();
    confirmationRef.current = modal.confirm({
      title: '确定要删除吗？',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        // 确认后再次检查字典写入权限。
        if (canWrite()) handleDelete(index);
      },
    });
  };

  const columns: TableColumnsType<DictLine> = [
    textColumn<DictLine>('编码', 'keyName', 180),
    textColumn<DictLine>('描述', 'keyValue', 260),
    { ...textColumn<DictLine>('排序', 'orders', 90), align: 'right' },
    {
      title: '操作',
      ...actionColumn(220),
      render: (_, _record, index) => (
        <ActionGroup>
          <Button type="link" size="small" onClick={() => handleView(_record)}>
            查看
          </Button>
          {!isReadOnly && _record.frozen !== 9999 && (
            <>
              <a onClick={() => handleEdit(index)}>编辑</a>
              <Divider type="vertical" />
              <a
                className="eva-delete-link"
                onClick={() => confirmDelete(index)}
              >
                删除
              </a>
            </>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <Card
      title="字典明细"
      styles={{ body: { padding: 15 } }}
      extra={
        <Button type="primary" onClick={handleAdd} disabled={isReadOnly}>
          新增明细
        </Button>
      }
    >
      <Table<DictLine>
        scroll={{ x: 750 }}
        onRow={(record) => viewRow(() => handleView(record))}
        size="small"
        rowKey={(_record, index) => `${index}-${_record.keyName}`}
        dataSource={lines}
        columns={columns}
        pagination={false}
      />
      {modalType !== '' && (modalType === 'view' || !isReadOnly) && (
        <LineAOEForm
          modalType={modalType}
          setModalType={setModalType}
          lines={lines}
          setLines={setLines}
          editIndex={editIndex}
          setEditIndex={setEditIndex}
          isCurrent={isCurrent}
          readOnly={
            isReadOnly ||
            (editIndex !== '' && lines[editIndex]?.frozen === 9999)
          }
        />
      )}
    </Card>
  );
};

export default LineList;
