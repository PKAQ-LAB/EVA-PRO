import { App, Button, Card, Col, Form, Input, Row, Skeleton } from 'antd';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { DictItem, DictLine } from './data.d';
import LineList from './linelist';
import { isReadonlyDict } from './readonly';
import { editDict } from './service';

export type OperateType = '' | 'create' | 'edit' | 'view';

export interface DictAOEFormProps {
  // 检查当前写入资格的方法。
  canWrite?: () => boolean;
  // 是否显示写入操作。
  writeVisible?: boolean;
  // 业务操作类型编码。
  operateType: OperateType;
  // 切换表单操作模式的方法。
  setOperateType: (v: OperateType) => void;
  // 当前操作的记录。
  currentItem: Partial<DictItem>;
  // 操作成功后的通知。
  onSuccess: () => Promise<void> | void;
  // 是否正在加载。
  loading?: boolean;
  // 未保存状态变化通知。
  onDirtyChange?: (dirty: boolean) => void;
  // 处理状态变化通知。
  onBusyChange?: (busy: boolean) => void;
}

const TITLE: Record<Exclude<OperateType, ''>, string> = {
  create: '新增',
  edit: '编辑',
  view: '查看',
};

const formItemLayout = {
  labelCol: { flex: '0 0 100px' },
  wrapperCol: { flex: 'auto' },
};

/**
 * 编辑字典信息。
 * 根据当前分类和只读状态管理字典主项及明细。
 */
const DictAOEForm: React.FC<DictAOEFormProps> = ({
  operateType,
  setOperateType,
  currentItem,
  onSuccess,
  loading = false,
  onDirtyChange,
  onBusyChange,
  canWrite: canMaintain = () => false,
  writeVisible = true,
}) => {
  const [form] = Form.useForm<DictItem>();
  const { message: msg } = App.useApp();
  const [submitting, setSubmitting] = useState(false);
  const saving = useRef(false);
  const [savedValues, setSavedValues] = useState<{
    // 当前条目。
    item: Partial<DictItem>;
    // 表单字段集合。
    values: Partial<DictItem>;
  }>();
  const displayed =
    savedValues?.item === currentItem ? savedValues.values : currentItem;
  const permissionRef = useRef(canMaintain);
  permissionRef.current = canMaintain;

  /**
   * 呈现只读字典值。
   * 统一空值和有效文本的显示方式。
   */
  const readonlyValue = (value: unknown, multiline = false) => (
    <div
      className={`eva-view-value${multiline ? ' eva-view-value-multiline' : ''}`}
      aria-busy={loading}
    >
      {loading ? (
        <Skeleton.Node
          active
          styles={{
            root: { width: '100%' },
            content: {
              width: '100%',
              height: multiline
                ? 'calc(var(--ant-font-height, 22px) * 5)'
                : 'var(--ant-font-height, 22px)',
            },
          }}
        />
      ) : (
        String(value ?? '').trim() || '—'
      )}
    </div>
  );
  const [lines, setLines] = useState<DictLine[]>(currentItem?.lines ?? []);

  useEffect(() => {
    setSavedValues(undefined);
    setLines(currentItem?.lines ?? []);
    form.resetFields();

    // 选中字典后回填主项表单。
    if (currentItem) form.setFieldsValue(currentItem as DictItem);
    onDirtyChange?.(false);
  }, [currentItem, form, onDirtyChange]);

  const isReadOnly =
    loading ||
    operateType === '' ||
    operateType === 'view' ||
    !canMaintain() ||
    (operateType !== 'create' && isReadonlyDict(currentItem));
  // 每次对象或只读上下文切换都建立新会话，返回同一对象也不恢复旧回调。
  const session = useMemo(() => ({ active: false }), [currentItem, isReadOnly]);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  /**
   * 核对当前编辑上下文。
   * 防止已切换记录的请求继续更新界面。
   */
  const isCurrent = useCallback(
    () =>
      session.active &&
      sessionRef.current === session &&
      !isReadOnly &&
      permissionRef.current(),
    [session, isReadOnly],
  );
  useLayoutEffect(() => {
    session.active = true;
    setSubmitting(false);
    return () => {
      session.active = false;
    };
  }, [session]);

  /**
   * 保存字典。
   * 校验表单并确认当前字典仍可修改后再提交。
   */
  const handleSaveClick = async () => {
    // 忽略过期窗口和重复保存。
    if (!isCurrent() || saving.current) return;
    saving.current = true;
    onBusyChange?.(true);
    setSubmitting(true);
    try {
      const values = await form.validateFields().catch(() => undefined);

      // 表单校验通过且仍为当前字典才能提交。
      if (!values || !isCurrent()) return;
      const res = await editDict({
        ...values,
        id: currentItem.id,
        category: currentItem.id ? currentItem.category : undefined,
        lines,
      });

      // 成功后记录最新已保存值。
      if (isCurrent() && res.success) {
        setSavedValues({ item: currentItem, values });
        msg.success('保存成功');
        onDirtyChange?.(false);
        setOperateType('view');
        await onSuccess();
      }
      // 只向当前字典展示保存失败反馈。
      else if (isCurrent()) {
        msg.error('保存失败，请重试');
      }
    } catch {
      // 忽略切换字典前发出的请求异常。
      if (isCurrent()) msg.error('保存失败，请重试');
    } finally {
      saving.current = false;
      onBusyChange?.(false);

      // 仅清理当前字典的加载状态。
      if (isCurrent()) setSubmitting(false);
    }
  };

  return (
    <>
      <Form
        component={isReadOnly ? 'div' : 'form'}
        colon
        form={form}
        layout="horizontal"
        {...formItemLayout}
        disabled={isReadOnly || submitting}
        onValuesChange={() => {
          // 当前字典的字段变化才计入未保存内容。
          if (isCurrent()) onDirtyChange?.(true);
        }}
      >
        <Card
          title={`${TITLE[operateType as 'create' | 'edit' | 'view'] ?? ''}字典信息`}
          extra={
            writeVisible && (
              <Button
                loading={submitting}
                type="primary"
                onClick={handleSaveClick}
                disabled={isReadOnly}
              >
                保存
              </Button>
            )
          }
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                label="字典编码"
                name={isReadOnly ? undefined : 'code'}
                rules={isReadOnly ? undefined : [{ required: true }]}
              >
                {isReadOnly ? (
                  readonlyValue(displayed.code)
                ) : (
                  <Input maxLength={30} disabled={submitting} />
                )}
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label="字典描述"
                name={isReadOnly ? undefined : 'name'}
                rules={isReadOnly ? undefined : [{ required: true }]}
              >
                {isReadOnly ? (
                  readonlyValue(displayed.name)
                ) : (
                  <Input maxLength={30} disabled={submitting} />
                )}
              </Form.Item>
            </Col>
          </Row>
          <Row>
            <Col span={24}>
              <Form.Item label="备注" name={isReadOnly ? undefined : 'remark'}>
                {isReadOnly ? (
                  readonlyValue(displayed.remark, true)
                ) : (
                  <Input.TextArea
                    maxLength={200}
                    disabled={isReadOnly || submitting}
                    rows={5}
                  />
                )}
              </Form.Item>
            </Col>
          </Row>
        </Card>
      </Form>
      <LineList
        lines={lines}
        setLines={(next) => {
          // 保存期间锁定明细集合。
          if (isCurrent() && !saving.current) {
            setLines(next);
            onDirtyChange?.(true);
          }
        }}
        isCurrent={isCurrent}
        operateType={isReadOnly || submitting ? 'view' : operateType}
      />
    </>
  );
};

export default DictAOEForm;
