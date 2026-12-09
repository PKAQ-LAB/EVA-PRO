import { Alert, Button, Empty, Modal, Skeleton, Space, Table } from 'antd';
import { useEffect, useState } from 'react';
import { TextCell, textColumn } from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import type { RoleModuleNode, RoleModuleResponse } from '../role/data.d';
import { listRoleModules } from '../role/service';
import type { RoleItem } from './data.d';

interface GrantedNode extends RoleModuleNode {
  // 是否已经授予。
  granted: boolean;
  // 授权模块的直接下级。
  children?: GrantedNode[];
}

/**
 * 构建已授权模块树。
 * 保留获得授权的节点及展示它们所需的上级路径。
 */
function grantedTree(
  data: NonNullable<RoleModuleResponse['data']>,
): GrantedNode[] {
  const checked = new Set(data.checked ?? []);

  /**
   * 筛选授权分支。
   * 递归收集当前节点及下级的授权信息。
   */
  const visit = (nodes: RoleModuleNode[]): GrantedNode[] =>
    nodes.flatMap((node) => {
      const selected = new Set(
        (data.checkedResource?.[node.id] ?? []).map(String),
      );
      const resources = (node.resources ?? []).filter((resource) =>
        selected.has(resource.id),
      );
      const children = visit(node.children ?? []);
      const granted = checked.has(node.id) || resources.length > 0;

      // 去掉未授权且无授权后代的分支。
      if (!granted && !children.length) return [];
      // 父目录只为保留结构，不把候选节点或资源当成该角色的授权。
      return [
        {
          ...node,
          resources,
          children: children.length ? children : undefined,
          granted,
        },
      ];
    });
  return visit(data.modules ?? []);
}

/**
 * 展示角色的模块授权。
 * 仅展示所选角色可读取的模块与资源。
 */
export default function RoleModulesView({
  role,
  onClose,
}: {
  // 当前授权角色。
  role: RoleItem;
  // 关闭当前窗口的回调。
  onClose: () => void;
}) {
  const canAction = useMenuAccess('/sys/role');
  const [state, setState] = useState<{
    // 是否正在加载。
    loading: boolean;
    // 当前记录集合。
    records: GrantedNode[];
    // 当前捕获的错误。
    error?: string;
  }>({ loading: true, records: [] });
  const roleId = role.id;
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    setState({ loading: true, records: [] });
    setExpandedKeys([]);

    // 没有角色或未获读取权时清空展示。
    if (!roleId?.trim() || !canAction('read')) {
      setState({
        loading: false,
        records: [],
        error: '角色编号缺失，无法读取模块权限',
      });
      return () => {
        active = false;
      };
    }
    void listRoleModules(roleId)
      .then((response) => {
        // 忽略关闭窗口后或无权查看的响应。
        if (!active || !canAction('read')) return;

        // 模块授权读取失败时不展示不完整结果。
        if (response.success !== true || !response.data) throw new Error();
        const records = grantedTree(response.data);

        /**
         * 收集父节点标识。
         * 为展开上级路径准备节点键集合。
         */
        const parentKeys = (nodes: GrantedNode[]): string[] =>
          nodes.flatMap((node) =>
            node.children?.length
              ? [node.id, ...parentKeys(node.children)]
              : [],
          );
        setExpandedKeys(parentKeys(records));
        setState({ loading: false, records });
      })
      .catch((error: unknown) => {
        // 过期请求不得改变当前错误状态。
        if (!active || !canAction('read')) return;
        const status = (
          error as
            | {
                // 接口原始响应。
                response?: {
                  // 请求返回的状态码。
                  status?: number;
                };
              }
            | undefined
        )?.response?.status;
        setState({
          loading: false,
          records: [],
          error:
            status === 403
              ? '无权限查看此角色模块权限'
              : '模块权限加载失败，请稍后重试',
        });
      });
    return () => {
      active = false;
    };
  }, [roleId, canAction]);

  return (
    <Modal
      open
      title={`${role.name || '—'} · 模块权限（只读）`}
      width={860}
      centered
      mask={{ closable: false }}
      onCancel={onClose}
      styles={{ body: { maxHeight: '65vh', overflow: 'auto' } }}
      footer={
        <Button htmlType="button" onClick={onClose}>
          关闭权限查看
        </Button>
      }
    >
      <div aria-busy={state.loading} style={{ minHeight: 320 }}>
        <Table<GrantedNode>
          size="small"
          rowKey="id"
          dataSource={state.records}
          pagination={false}
          title={
            state.error
              ? () => (
                  <Alert
                    className="eva-view-notice"
                    type="error"
                    showIcon
                    title={state.error}
                  />
                )
              : undefined
          }
          locale={{
            emptyText: state.loading ? (
              <div>
                <div role="status">加载中...</div>
                <div aria-hidden="true">
                  <Skeleton active title={false} paragraph={{ rows: 3 }} />
                </div>
              </div>
            ) : state.error ? (
              <span />
            ) : (
              <Empty description="暂无已授予模块权限" />
            ),
          }}
          expandable={{
            expandedRowKeys: expandedKeys,
            onExpandedRowsChange: (keys) => setExpandedKeys(keys.map(String)),
          }}
          scroll={{ x: 720 }}
          columns={[
            textColumn<GrantedNode>('模块名称', 'name', 240),
            {
              title: '授权情况',
              width: 110,
              align: 'center',
              render: (_, node) => (node.granted ? '已授权' : '上级目录'),
            },
            {
              title: '已授予资源',
              render: (_, node) => (
                <Space wrap>
                  {node.resources?.length
                    ? node.resources.map((resource) => (
                        <TextCell
                          key={resource.id}
                          text={resource.resourceDesc}
                          maxWidth={260}
                        />
                      ))
                    : '—'}
                </Space>
              ),
            },
          ]}
        />
      </div>
    </Modal>
  );
}
