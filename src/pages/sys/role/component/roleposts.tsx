import { Alert, Button, Skeleton, Table } from 'antd';
import { useEffect, useState } from 'react';
import type { RolePostItem } from '../data.d';
import { queryRolePosts } from '../service';

interface Props {
  // 当前编辑上下文标识。
  identity: string;
  // 已选岗位标识集合。
  value: string[];
  // 取值变化通知。
  onChange: (ids: string[]) => void;
  // 选择有效性变化通知。
  onValidChange: (valid: boolean) => void;
  // 是否只允许查看。
  readOnly: boolean;
  // 是否禁止交互。
  disabled: boolean;
  // 是否仍在等待上级资料。
  waiting: boolean;
}

/**
 * 选择角色数据岗位。
 * 读取可选岗位并核验已保存的岗位是否仍然有效。
 */
export default function RolePosts({
  identity,
  value,
  onChange,
  onValidChange,
  readOnly,
  disabled,
  waiting,
}: Props) {
  const [rows, setRows] = useState<RolePostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setRows([]);
    setError(false);
    setLoading(true);

    // 角色资料就绪后再读取候选岗位。
    if (!waiting) {
      void queryRolePosts()
        .then((res) => {
          // 无效岗位响应不能作为空列表使用。
          if (res.success !== true || !Array.isArray(res.data))
            throw new Error('岗位列表不可用');
          const seen = new Set<string>();

          /**
           * 展开候选节点。
           * 递归提取各层选项以便按标识查找。
           */
          const flatten = (nodes: RolePostItem[]): RolePostItem[] =>
            nodes.flatMap((node) => {
              // 岗位标识必须有效且不可重复。
              if (
                typeof node.id !== 'string' ||
                !/^[1-9]\d*$/.test(node.id) ||
                seen.has(node.id)
              )
                throw new Error('岗位标识无效');
              seen.add(node.id);
              return [
                { ...node, children: undefined },
                ...flatten(node.children ?? []),
              ];
            });
          const next = flatten(res.data);

          // 只回填当前请求得到的岗位。
          if (active) setRows(next);
        })
        .catch(() => {
          // 组件已卸载时忽略岗位加载错误。
          if (active) setError(true);
        })
        .finally(() => {
          // 仅为有效的岗位面板结束加载。
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [identity, retry, waiting]);

  const selectedKey = JSON.stringify(value);

  /**
   * 判断岗位是否可选。
   * 正常或内置只读岗位可作为范围，锁定岗位不可选。
   */
  const eligible = (row: RolePostItem) =>
    row.frozen === 0 || row.frozen === 9999;
  const invalid = value.filter(
    (id) => !rows.some((row) => row.id === id && eligible(row)),
  );
  const valid =
    !loading && !error && !waiting && value.length > 0 && invalid.length === 0;
  useEffect(() => {
    onValidChange(valid);
  }, [valid, selectedKey, onValidChange]);
  const missing = value
    .filter((id) => !rows.some((row) => row.id === id))
    .map((id) => ({ id, title: `岗位不可用（${id}）` }));
  const visible = readOnly
    ? [...rows.filter((row) => value.includes(row.id)), ...missing]
    : [...rows, ...missing];
  return (
    <section
      aria-label="指定岗位"
      aria-busy={loading || waiting}
      style={{ minWidth: 0, minHeight: 300 }}
    >
      <div style={{ marginBottom: 12 }}>指定岗位</div>
      {error ? (
        <Alert
          type="error"
          title="岗位列表加载失败，请重试"
          action={
            <Button onClick={() => setRetry((count) => count + 1)}>
              重试岗位
            </Button>
          }
        />
      ) : null}
      {loading || waiting ? (
        <>
          <span role="status">加载中...</span>
          <Skeleton active paragraph={{ rows: 6 }} />
        </>
      ) : error ? null : (
        <>
          {invalid.length > 0 && (
            <Alert
              type="warning"
              title="已选岗位已失效或不可见，请移除后重新选择"
            />
          )}
          {!readOnly && value.length === 0 && <div>请选择至少一个有效岗位</div>}
          <Table<RolePostItem>
            aria-label="岗位列表"
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={visible}
            scroll={{ y: 340 }}
            columns={[
              {
                title: '岗位名称',
                dataIndex: 'title',
                render: (title) => title || '—',
              },
              {
                title: '状态',
                render: (_, row) => (eligible(row) ? '有效' : '失效或不可用'),
              },
            ]}
            rowSelection={
              readOnly
                ? undefined
                : {
                    selectedRowKeys: value,
                    checkStrictly: true,
                    onChange: (keys) => {
                      // 仅在可编辑时提交所选岗位标识。
                      if (!disabled) onChange(keys.map(String));
                    },
                    getCheckboxProps: (row) => ({
                      disabled:
                        disabled || (!eligible(row) && !value.includes(row.id)),
                    }),
                  }
            }
          />
        </>
      )}
    </section>
  );
}
