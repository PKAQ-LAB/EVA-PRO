import { Alert, Button, Form, Skeleton, TreeSelect } from 'antd';
import { useEffect, useState } from 'react';
import { findTreeNode } from '@/utils/treeOperations';
import type { OrgItem } from '../../organization/data.d';
import { queryOrgs } from '../../organization/service';

interface Props {
  // 当前编辑上下文标识。
  identity: string;
  // 已选部门标识集合。
  value: string[];
  // 是否仍在等待上级资料。
  waiting: boolean;
  // 是否只允许查看。
  readOnly: boolean;
  // 是否禁止交互。
  disabled: boolean;
  // 取值变化通知。
  onChange: (ids: string[]) => void;
  // 选项就绪状态变化通知。
  onReadyChange: (ready: boolean) => void;
}

/**
 * 选择角色数据部门。
 * 加载部门树并回显当前角色的授权范围。
 */
export default function RoleDepartments({
  identity,
  value,
  waiting,
  readOnly,
  disabled,
  onChange,
  onReadyChange,
}: Props) {
  const [rows, setRows] = useState<OrgItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setRows([]);
    setLoading(true);
    setError(false);

    // 等待角色资料就绪再查询候选部门。
    if (!waiting)
      void queryOrgs()
        .then((res) => {
          // 部门接口必须成功且返回数组。
          if (res.success !== true || !Array.isArray(res.data))
            throw new Error('部门不可用');

          // 只为仍挂载的部门树设置选项。
          if (active) setRows(res.data);
        })
        .catch(() => {
          // 仅当前部门选择器需要展示加载失败。
          if (active) setError(true);
        })
        .finally(() => {
          // 忽略过期部门请求的结束通知。
          if (active) setLoading(false);
        });
    return () => {
      active = false;
    };
  }, [identity, waiting, retry]);
  const ready = !loading && !error && !waiting;
  useEffect(() => {
    onReadyChange(ready);
  }, [ready, onReadyChange]);
  return (
    <section
      aria-label="指定部门"
      aria-busy={loading || waiting}
      style={{ minWidth: 0, minHeight: 300 }}
    >
      <div style={{ marginBottom: 12 }}>指定部门</div>
      {error ? (
        <Alert
          type="error"
          title="部门列表加载失败，请重试"
          action={
            <Button onClick={() => setRetry((count) => count + 1)}>
              重试部门
            </Button>
          }
        />
      ) : null}
      {loading || waiting ? (
        <>
          <span role="status">加载中...</span>
          <Skeleton active paragraph={{ rows: 6 }} />
        </>
      ) : error ? null : readOnly ? (
        <Form.Item label="选择部门">
          <div className="eva-view-value">
            {value.length
              ? value
                  .map((id) => findTreeNode(rows, id)?.name || '—')
                  .join('、')
              : '—'}
          </div>
        </Form.Item>
      ) : (
        <TreeSelect<string[]>
          aria-label="选择部门"
          style={{ width: '100%' }}
          treeData={rows}
          fieldNames={{ label: 'name', value: 'id', children: 'children' }}
          treeCheckable
          treeDefaultExpandAll
          multiple
          tagRender={() => <></>}
          allowClear
          value={value}
          disabled={disabled}
          open={!disabled}
          listHeight={300}
          getPopupContainer={(trigger) => trigger.parentElement ?? trigger}
          styles={{
            popup: {
              root: { position: 'relative', inset: 'auto', boxShadow: 'none' },
            },
          }}
          onChange={(ids) => {
            // 可编辑时统一所选部门标识并回传。
            if (!disabled) onChange(ids.map(String));
          }}
        />
      )}
    </section>
  );
}
