import { App, AutoComplete, Button, Form, Input, Modal } from 'antd';
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import DictSelector from '@/components/DictSelector';
import useFormDialogStyles from '@/components/FormDialog/useStyles';
import type { ModuleResource } from './data.d';

export type LineModalType = '' | 'create' | 'edit' | 'view';

export interface ModuleLineAOEFormProps {
  // 明细窗口操作模式。
  modalType: LineModalType;
  // 切换明细窗口模式的方法。
  setModalType: (v: LineModalType) => void;
  // 主记录下的明细集合。
  lines: ModuleResource[];
  // 更新明细集合的方法。
  setLines: (lines: ModuleResource[]) => void;
  // 当前编辑行下标。
  editIndex: number | '';
  // 切换编辑行的方法。
  setEditIndex: (v: number | '') => void;
  // 资源类型字典选项。
  resourceTypeDict?: Record<string, string>;
  // 当前查看的记录。
  viewRecord?: ModuleResource;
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
 * 编辑模块资源。
 * 在所属模块下维护资源路径、类型和动作键。
 */
const ModuleLineAOEForm: React.FC<ModuleLineAOEFormProps> = ({
  modalType,
  setModalType,
  lines,
  setLines,
  editIndex,
  setEditIndex,
  resourceTypeDict,
  viewRecord,
  readOnly = false,
}) => {
  const [form] = Form.useForm<ModuleResource>();
  const { modal } = App.useApp();
  const dialogStyles = useFormDialogStyles();
  const isView = modalType === 'view';
  const disabled = isView || readOnly;
  const session = useRef(0);
  useLayoutEffect(() => {
    session.current += 1;
    return () => {
      session.current += 1;
    };
  }, [modalType, editIndex, readOnly]);

  useEffect(() => {
    // 展示资源详情时不初始化编辑字段。
    if (modalType === '' || isView) return;
    form.resetFields();

    // 从当前资源行回填表单。
    if (editIndex !== '' && lines[editIndex]) {
      form.setFieldsValue(lines[editIndex]);
      return;
    }
    form.setFieldsValue({ resourceType: 'GET' });
  }, [modalType, editIndex, lines, form, isView, viewRecord]);

  /**
   * 保存模块资源。
   * 校验当前行后将新增或编辑结果写回明细集合。
   */
  const handleSaveClick = async () => {
    // 只接受可编辑窗口提交的资源。
    if (disabled || (modalType !== 'create' && modalType !== 'edit')) return;
    const request = session.current;
    const values = await form.validateFields().catch(() => undefined);

    // 丢弃窗口切换前的校验结果。
    if (!values || request !== session.current) return;
    const exist = lines.find(
      (value, index) =>
        index !== editIndex &&
        Boolean(
          values.resourceUrl &&
            values.resourceUrl === value.resourceUrl &&
            values.resourceType === value.resourceType &&
            (values.actionKey?.trim() || null) ===
              (value.actionKey?.trim() || null),
        ),
    );

    // 重复资源不得加入模块。
    if (exist) {
      modal.warning({
        title: '资源重复',
        content: '同类型资源路径已经存在',
      });
      return;
    }
    const next = [...lines];

    // 按原索引替换编辑后的资源。
    if (editIndex !== '') {
      next[editIndex] = {
        ...next[editIndex],
        resourceDesc: values.resourceDesc,
        actionKey: values.actionKey?.trim() || null,
        resourceType: values.resourceType,
        resourceUrl: values.resourceUrl,
      };
    } else {
      next.push({
        resourceDesc: values.resourceDesc,
        actionKey: values.actionKey?.trim() || null,
        resourceType: values.resourceType,
        resourceUrl: values.resourceUrl,
      });
    }
    setModalType('');
    setEditIndex('');
    setLines(next);
  };

  return (
    <Modal
      styles={dialogStyles}
      mask={{ closable: false }}
      cancelText="取消"
      okText="提交"
      centered
      onCancel={() => setModalType('')}
      open={modalType !== ''}
      width={500}
      onOk={handleSaveClick}
      footer={
        isView ? (
          <Button onClick={() => setModalType('')}>关闭</Button>
        ) : undefined
      }
      okButtonProps={{ disabled }}
      title={`${TITLE[modalType as Exclude<LineModalType, ''>] ?? '查看'}资源`}
    >
      {isView ? (
        <Form
          key="view"
          component="div"
          colon
          layout="horizontal"
          {...formItemLayout}
        >
          <Form.Item label="资源描述">
            <span className="eva-view-value">
              {viewRecord?.resourceDesc?.trim() || '—'}
            </span>
          </Form.Item>
          <Form.Item label="动作标识">
            <span className="eva-view-value">
              {viewRecord?.actionKey || '—'}
            </span>
          </Form.Item>
          <Form.Item label="资源类型">
            <span className="eva-view-value">
              {resourceTypeDict?.[viewRecord?.resourceType ?? ''] ||
                viewRecord?.resourceType ||
                '—'}
            </span>
          </Form.Item>
          <Form.Item label="资源路径">
            <span className="eva-view-value">
              {viewRecord?.resourceUrl?.trim() || '—'}
            </span>
          </Form.Item>
        </Form>
      ) : (
        <Form
          key="write"
          colon
          disabled={disabled}
          layout="horizontal"
          form={form}
          {...formItemLayout}
          onSubmitCapture={(event) => {
            // 禁用时阻止隐式表单提交。
            if (disabled) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <Form.Item
            label="资源描述"
            name="resourceDesc"
            rules={[{ required: true, max: 30 }]}
          >
            <Input placeholder="例如：新增、查询、修改、删除" />
          </Form.Item>
          <Form.Item
            label="动作标识"
            name="actionKey"
            rules={[
              {
                validator: (_, value) =>
                  !value?.trim() ||
                  /^[a-z][A-Za-z0-9_]{0,63}$/.test(value.trim())
                    ? Promise.resolve()
                    : Promise.reject(
                        new Error('以小写字母开头，最多64位字母、数字或下划线'),
                      ),
              },
            ]}
          >
            <AutoComplete
              allowClear
              options={['list', 'read', 'create', 'update', 'delete'].map(
                (value) => ({ value }),
              )}
              placeholder="选择标准动作或输入自定义动作，可留空"
            />
          </Form.Item>
          <Form.Item
            label="资源类型"
            name="resourceType"
            rules={[{ required: true }]}
          >
            <DictSelector
              code="RESOURCE_TYPE"
              data={resourceTypeDict}
              showall={false}
              disabled={disabled}
            />
          </Form.Item>
          <Form.Item
            label="资源路径"
            name="resourceUrl"
            rules={[
              {
                required: true,
                max: 300,
                whitespace: true,
                pattern: /^\/[a-zA-Z_]*[/a-zA-Z_0-9*]{1,300}$/,
                message:
                  '路径格式错误，必须以 / 开头，仅允许使用字母、数字或 *',
              },
            ]}
          >
            <Input />
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
};

export default ModuleLineAOEForm;
