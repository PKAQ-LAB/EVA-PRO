import { PlusOutlined } from '@ant-design/icons';
import { useModel } from '@umijs/max';
import { App, Button, Divider, Table, type TableColumnsType } from 'antd';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  TextCell,
  textColumn,
} from '@/components/TablePresentation';
import { ownedDictionary } from '@/utils/dictionaryState';
import type { ModuleResource } from './data.d';
import ModuleLineAOEForm, { type LineModalType } from './lineaoeform';

export interface ModuleLineListProps {
  // 主记录下的明细集合。
  lines: ModuleResource[];
  // 更新明细集合的方法。
  setLines: (lines: ModuleResource[]) => void;
  // 是否只允许查看。
  readOnly?: boolean;
  // 窗口可见性变化通知。
  onDialogOpenChange?: (open: boolean) => void;
}

/**
 * 展示模块资源列表。
 * 在当前模块内管理资源行的增删改查。
 */
const ModuleLineList: React.FC<ModuleLineListProps> = ({
  lines,
  setLines,
  readOnly = false,
  onDialogOpenChange,
}) => {
  const { modal } = App.useApp();
  const { initialState } = useModel('@@initialState');
  const [modalType, setModalType] = useState<LineModalType>('');
  const [editIndex, setEditIndex] = useState<number | ''>('');
  const [viewRecord, setViewRecord] = useState<ModuleResource>();
  const writable = useRef(!readOnly);
  useLayoutEffect(() => {
    writable.current = !readOnly;
    return () => {
      writable.current = false;
    };
  }, [readOnly]);
  useEffect(() => {
    onDialogOpenChange?.(modalType !== '');
    return () => onDialogOpenChange?.(false);
  }, [modalType, onDialogOpenChange]);
  useEffect(() => {
    // 进入只读状态后收起资源编辑窗口。
    if (readOnly && modalType !== 'view') setModalType('');
  }, [readOnly, modalType]);

  /**
   * 查看模块资源。
   * 按当前行定位只读明细。
   */
  const handleView = (record: ModuleResource) => {
    setViewRecord({ ...record });
    setModalType('view');
  };
  const resourceTypeDict = ownedDictionary(initialState)?.RESOURCE_TYPE as
    | Record<string, string>
    | undefined;

  /**
   * 新增模块资源。
   * 切换到新增模式，避免回填已有明细。
   */
  const handleAdd = () => {
    // 只允许可写模块添加资源。
    if (!writable.current) return;
    setEditIndex('');
    setModalType('create');
  };

  /**
   * 编辑模块资源。
   * 用明细位置定位需要回填的记录。
   */
  const handleEdit = (index: number) => {
    // 只允许可写模块编辑资源。
    if (!writable.current) return;
    setEditIndex(index);
    setModalType('edit');
  };

  /**
   * 删除模块资源。
   * 在当前明细集合中移除目标行。
   */
  const handleDelete = (index: number) => {
    // 只允许可写模块移除资源。
    if (!writable.current) return;
    const next = [...lines];
    next.splice(index, 1);
    setLines(next);
  };

  /**
   * 确认删除模块资源。
   * 在用户确认后再移除选中的模块资源。
   */
  const confirmDelete = (index: number) => {
    // 准备删除前重新检查写入状态。
    if (!writable.current) return;
    modal.confirm({
      title: '确定要删除吗？',
      centered: true,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => handleDelete(index),
    });
  };

  const columns: TableColumnsType<ModuleResource> = [
    textColumn<ModuleResource>('资源描述', 'resourceDesc', 220),
    textColumn<ModuleResource>('动作标识', 'actionKey', 180),
    textColumn<ModuleResource>('资源路径', 'resourceUrl', 300),
    {
      title: '资源类型',
      dataIndex: 'resourceType',
      width: 140,
      align: 'center',
      ellipsis: { showTitle: false },
      render: (_, record) => (
        <TextCell
          text={
            resourceTypeDict?.[record.resourceType ?? ''] ?? record.resourceType
          }
        />
      ),
    },
    {
      title: '操作',
      ...actionColumn(220),
      render: (_, record, index) => (
        <ActionGroup>
          <Button type="link" size="small" onClick={() => handleView(record)}>
            查看
          </Button>
          {!readOnly && record.resourceType !== '*' && (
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
    <>
      <Divider>资源信息</Divider>
      {!readOnly && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            style={{ marginBottom: 10 }}
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => handleAdd()}
          >
            新增资源
          </Button>
        </div>
      )}
      <Table<ModuleResource>
        scroll={{ x: 880 }}
        onRow={(record) => viewRow(() => handleView(record))}
        size="small"
        rowKey={(_record, index) => `${index}-${_record.resourceUrl}`}
        columns={columns}
        dataSource={lines}
        pagination={false}
      />
      {modalType !== '' && (!readOnly || modalType === 'view') && (
        <ModuleLineAOEForm
          modalType={modalType}
          setModalType={setModalType}
          lines={lines}
          setLines={(next) => {
            // 确认后仍可写才更新资源集合。
            if (writable.current) setLines(next);
          }}
          editIndex={editIndex}
          setEditIndex={setEditIndex}
          resourceTypeDict={resourceTypeDict}
          viewRecord={viewRecord}
          readOnly={readOnly}
        />
      )}
    </>
  );
};

export default ModuleLineList;
