import { App, Button, Form, Input, Modal } from 'antd';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import useFormDialogStyles from '@/components/FormDialog/useStyles';
import type { DictLine } from './data.d';

export type LineModalType = '' | 'create' | 'edit' | 'view';

export interface LineAOEFormProps {
  // 明细窗口操作模式。
  modalType: LineModalType;
  // 切换明细窗口模式的方法。
  setModalType: (v: LineModalType) => void;
  // 主记录下的明细集合。
  lines: DictLine[];
  // 更新明细集合的方法。
  setLines: (lines: DictLine[]) => void;
  // 当前编辑行下标。
  editIndex: number | '';
  // 切换编辑行的方法。
  setEditIndex: (v: number | '') => void;
  // 检查操作是否仍属于当前窗口。
  isCurrent: () => boolean;
  // 是否只允许查看。
  readOnly?: boolean;
}

const TITLE: Record<Exclude<LineModalType, ''>, string> = {
  create: '新增',
  edit: '编辑',
  view: '查看',
};

const formItemLayout = {
  labelCol: { flex: '0 0 100px' },
  wrapperCol: { flex: 'auto' },
};

/**
 * 编辑字典明细。
 * 在当前字典下维护编码、描述和排序。
 */
const LineAOEForm: React.FC<LineAOEFormProps> = ({
  modalType,
  setModalType,
  lines,
  setLines,
  editIndex,
  setEditIndex,
  isCurrent,
  readOnly = false,
}) => {
  const [form] = Form.useForm<DictLine>();
  const dialogStyles = useFormDialogStyles();
  const { modal } = App.useApp();
  const isView = modalType === 'view';
  const record = editIndex !== '' ? lines[editIndex] : undefined;

  /**
   * 显示字典明细字段。
   * 对缺失的只读内容提供统一占位符。
   */
  const textValue = (value: unknown) => (
    <div className="eva-view-value">{String(value ?? '').trim() || '—'}</div>
  );
  const session = useMemo(
    () => ({ active: false }),
    [modalType, editIndex, lines, isCurrent, readOnly],
  );
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useLayoutEffect(() => {
    session.active = true;
    return () => {
      session.active = false;
    };
  }, [session]);

  /**
   * 检查字典明细写入资格。
   * 根据当前操作上下文判断能否修改字典明细。
   */
  const canWrite = () =>
    (modalType === 'create' || modalType === 'edit') &&
    !readOnly &&
    session.active &&
    sessionRef.current === session &&
    isCurrent();

  useEffect(() => {
    // 关闭或只读时不初始化明细编辑表单。
    if (modalType === '' || isView) return;
    form.resetFields();

    // 按编辑位置回填已有明细。
    if (editIndex !== '' && lines[editIndex]) {
      form.setFieldsValue(lines[editIndex]);
    }
  }, [modalType, editIndex, lines, form, isView]);

  /**
   * 保存字典明细。
   * 校验当前行后将新增或编辑结果写回明细集合。
   */
  const handleSaveClick = async () => {
    // 只读字典不能写入明细。
    if (!canWrite()) return;
    const values = await form.validateFields().catch(() => undefined);

    // 校验完成后重新确认明细仍可写。
    if (!values || !canWrite()) return;
    // 校验编码是否重复
    const exist = lines.find(
      (v, i) => values.keyName === v.keyName && i !== editIndex,
    );

    // 阻止同一字典出现重复明细。
    if (exist) {
      modal.warning({ title: '编码重复', content: '字典编码已经存在' });
      return;
    }
    const next = [...lines];

    // 编辑时原位替换已有明细。
    if (editIndex !== '') {
      next[editIndex] = { ...next[editIndex], ...values };
    } else {
      next.push(values);
    }
    setModalType('');
    setEditIndex('');
    setLines(next);
  };

  return (
    <Modal
      styles={dialogStyles}
      maskClosable={false}
      cancelText="取消"
      okText="提交"
      centered
      onCancel={() => {
        // 只关闭仍属于当前操作的窗口。
        if (isView || canWrite()) setModalType('');
      }}
      open={modalType !== ''}
      width={500}
      onOk={isView ? undefined : handleSaveClick}
      footer={
        isView ? (
          <Button onClick={() => setModalType('')}>关闭</Button>
        ) : undefined
      }
      title={`${TITLE[modalType as Exclude<LineModalType, ''>] ?? '查看'}字典明细信息`}
    >
      <Form
        component={isView ? 'div' : 'form'}
        colon
        layout="horizontal"
        {...formItemLayout}
        form={isView ? undefined : form}
      >
        <Form.Item
          label="编码"
          name={isView ? undefined : 'keyName'}
          rules={isView ? undefined : [{ required: true }]}
        >
          {isView ? textValue(record?.keyName) : <Input maxLength={30} />}
        </Form.Item>
        <Form.Item
          label="描述"
          name={isView ? undefined : 'keyValue'}
          rules={isView ? undefined : [{ required: true }]}
        >
          {isView ? textValue(record?.keyValue) : <Input maxLength={30} />}
        </Form.Item>
        <Form.Item label="排序" name={isView ? undefined : 'orders'}>
          {isView ? textValue(record?.orders) : <Input maxLength={5} />}
        </Form.Item>
        <Form.Item label="备注">{textValue(record?.remark)}</Form.Item>
      </Form>
    </Modal>
  );
};

export default LineAOEForm;
