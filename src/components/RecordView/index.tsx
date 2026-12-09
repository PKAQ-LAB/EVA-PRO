import {
  Alert,
  Button,
  Descriptions,
  type DescriptionsProps,
  Drawer,
  Spin,
} from 'antd';
import { type MouseEvent, useEffect, useRef, useState } from 'react';

/**
 * 绑定双击查看。
 * 排除按钮、输入框和展开图标，避免行内操作误开详情。
 */
export function viewRow(onView: () => void) {
  return {
    onDoubleClick: (event: MouseEvent<HTMLElement>) => {
      const target = event.target;

      // 忽略行内交互控件的双击。
      if (
        !(target instanceof Element) ||
        target.closest(
          'button,a,input,select,textarea,label,[role="button"],[role="checkbox"],[role="radio"],[role="switch"],[role="combobox"],[contenteditable]:not([contenteditable="false"]),[data-no-row-view],.eva-table-text-tooltip,.ant-select,.ant-picker,.ant-input-number,.ant-table-row-expand-icon,.ant-table-selection-column,.ant-typography-copy',
        )
      )
        return;
      onView();
    },
  };
}

/**
 * 管理只读详情窗口。
 * 区分开窗、取数和关闭，防止旧结果覆盖当前记录。
 */
export function useRecordView<T>() {
  const sequence = useRef(0);
  const [state, setState] = useState<{
    // 窗口是否打开。
    open: boolean;
    // 是否正在加载。
    loading: boolean;
    // 当前组件使用的数据。
    data?: T;
    // 当前捕获的错误。
    error?: string;
  }>({ open: false, loading: false });
  useEffect(
    () => () => {
      sequence.current += 1;
    },
    [],
  );

  /**
   * 关闭详情窗口。
   * 使进行中的详情读取失效并收起窗口。
   */
  const close = () => {
    sequence.current += 1;
    setState({ open: false, loading: false });
  };

  /**
   * 打开详情窗口。
   * 用现成记录直接展示内容并使旧请求失效。
   */
  const show = (data: T) => {
    sequence.current += 1;
    setState({ open: true, loading: false, data });
  };

  /**
   * 读取选中记录。
   * 仅让当前请求更新详情状态。
   */
  const read = async (
    id: string | number | undefined,
    load: () => Promise<{
      // 请求是否成功。
      success?: boolean;
      // 当前组件使用的数据。
      data?: T;
    }>,
  ) => {
    // 缺少有效记录标识时不请求详情。
    if (id == null || String(id).trim() === '') return;
    const request = ++sequence.current;
    setState({ open: true, loading: true });
    try {
      const response = await load();

      // 忽略窗口切换前发出的请求。
      if (request !== sequence.current) return;

      // 拒绝失败结果和缺失的详情数据。
      if (response.success === false || !response.data)
        throw new Error('读取失败');
      setState({ open: true, loading: false, data: response.data });
    } catch {
      // 只为当前窗口显示读取失败状态。
      if (request === sequence.current)
        setState({
          open: true,
          loading: false,
          error: '详情读取失败，请关闭后重试',
        });
    }
  };
  return { ...state, close, show, read };
}

/**
 * 呈现只读详情。
 * 用同一布局展示加载占位、字段值与不可用状态。
 */
export default function RecordView<T>({
  title,
  view,
  items,
}: {
  // 展示标题。
  title: string;
  // 当前详情视图状态。
  view: ReturnType<typeof useRecordView<T>>;
  // 可展示的条目。
  items: (record: T) => NonNullable<DescriptionsProps['items']>;
}) {
  return (
    <Drawer
      title={title}
      open={view.open}
      onClose={view.close}
      size={640}
      closable={{ placement: 'end' }}
      destroyOnHidden
      extra={<Button onClick={view.close}>关闭</Button>}
    >
      {view.loading ? (
        <Spin description="加载中...">
          <div style={{ minHeight: 100 }} />
        </Spin>
      ) : view.error ? (
        <Alert type="error" showIcon title={view.error} />
      ) : view.data ? (
        <Descriptions
          bordered
          column={1}
          size="small"
          items={items(view.data).map((item) => ({
            ...item,
            children:
              item.children === '' || item.children == null
                ? '—'
                : item.children,
          }))}
        />
      ) : null}
    </Drawer>
  );
}
