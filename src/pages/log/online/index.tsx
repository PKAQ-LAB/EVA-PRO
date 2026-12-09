import {
  PageContainer,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import { Button, Descriptions, Drawer } from 'antd';
import React from 'react';
import { useRecordView, viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  TextCell,
  textColumn,
} from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import { formatLogTime } from '../format';
import { type OnlineUserItem, queryOnlineUsers } from './service';

const fmt = formatLogTime;

const OnlinePage: React.FC = () => {
  const canAction = useMenuAccess('/log/online');
  const view = useRecordView<OnlineUserItem>();
  const showMetadata = (record: OnlineUserItem) => {
    if (!canAction('read')) return;
    view.show({
      sessionId: record.sessionId,
      ip: record.ip,
      deviceModel: record.deviceModel,
      osName: record.osName,
      osVersion: record.osVersion,
      browserName: record.browserName,
      browserVersion: record.browserVersion,
      lastActiveAt: record.lastActiveAt,
      account: record.account,
      device: record.device,
      version: record.version,
      loginTime: record.loginTime,
      issuedAt: record.issuedAt,
      expireAt: record.expireAt,
    });
  };
  const columns: ProColumns<OnlineUserItem>[] = [
    textColumn<OnlineUserItem>('用户名', 'account', 180),
    { ...textColumn<OnlineUserItem>('设备', 'device', 180), search: false },
    { ...textColumn<OnlineUserItem>('版本', 'version', 130), search: false },
    {
      title: '登录时间',
      dataIndex: 'loginTime',
      search: false,
      width: 200,
      ellipsis: { showTitle: false },
      render: (_, record) => <TextCell text={fmt(record.loginTime)} />,
    },
    {
      title: '签发时间',
      dataIndex: 'issuedAt',
      search: false,
      width: 200,
      ellipsis: { showTitle: false },
      render: (_, record) => <TextCell text={fmt(record.issuedAt)} />,
    },
    {
      title: '过期时间',
      dataIndex: 'expireAt',
      search: false,
      width: 200,
      ellipsis: { showTitle: false },
      render: (_, record) => <TextCell text={fmt(record.expireAt)} />,
    },
    {
      ...textColumn<OnlineUserItem>('会话编号', 'sessionId', 240),
      search: false,
    },
    {
      title: '操作',
      key: 'view',
      ...actionColumn(100),
      render: (_, record) => (
        <ActionGroup>
          {canAction('read') && (
            <Button
              type="link"
              size="small"
              disabled={!canAction('read')}
              onClick={() => showMetadata(record)}
            >
              查看
            </Button>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <PageContainer
      className="eva-list-page"
      header={{ title: false, subTitle: false }}
    >
      <ProTable<OnlineUserItem>
        className="eva-page-pro-table"
        tableClassName="eva-page-table"
        scroll={{ x: 1560, y: '100%' }}
        onRow={(record) => viewRow(() => showMetadata(record))}
        defaultSize="small"
        columns={columns}
        headerTitle="在线用户名单"
        rowKey="sessionId"
        rowSelection={{}}
        request={async (params) => {
          if (!canAction('list')) return { data: [], total: 0, success: false };
          const res = await queryOnlineUsers(params);
          if (!canAction('list')) return { data: [], total: 0, success: false };
          return {
            data: res?.data ?? [],
            total: res?.total ?? res?.data?.length ?? 0,
            success: res?.success ?? true,
          };
        }}
        tableAlertRender={({ selectedRowKeys }) => (
          <div>
            已选择{' '}
            <span style={{ fontWeight: 600 }}>{selectedRowKeys.length}</span> 项
          </div>
        )}
      />
      <Drawer
        title="在线用户明细"
        closable={{ placement: 'end' }}
        width={600}
        open={view.open && canAction('read')}
        onClose={view.close}
        destroyOnHidden
      >
        {view.data && (
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="会话编号">
              {view.data.sessionId}
            </Descriptions.Item>
            <Descriptions.Item label="最近活动">
              {fmt(view.data.lastActiveAt)}
            </Descriptions.Item>
            <Descriptions.Item label="IP 地址">
              {view.data.ip || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="设备型号">
              {view.data.deviceModel || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="操作系统">
              {[view.data.osName, view.data.osVersion]
                .filter(Boolean)
                .join(' ') || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="浏览器">
              {[view.data.browserName, view.data.browserVersion]
                .filter(Boolean)
                .join(' ') || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="用户名">
              {view.data.account}
            </Descriptions.Item>
            <Descriptions.Item label="设备">
              {view.data.device}
            </Descriptions.Item>
            <Descriptions.Item label="版本">
              {view.data.version}
            </Descriptions.Item>
            <Descriptions.Item label="登录时间">
              {fmt(view.data.loginTime)}
            </Descriptions.Item>
            <Descriptions.Item label="签发时间">
              {fmt(view.data.issuedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="过期时间">
              {fmt(view.data.expireAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>
    </PageContainer>
  );
};

export default OnlinePage;
