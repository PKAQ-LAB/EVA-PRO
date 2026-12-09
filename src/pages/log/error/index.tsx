import {
  type ActionType,
  PageContainer,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  Divider,
  Drawer,
  Form,
  Row,
  Spin,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useRef, useState } from 'react';
import { useRecordView, viewRow } from '@/components/RecordView';
import {
  ActionGroup,
  actionColumn,
  textColumn,
} from '@/components/TablePresentation';
import useMenuAccess from '@/utils/useMenuAccess';
import { type ErrorLogItem, getErrorLog, queryErrorLogs } from './service';

const { RangePicker } = DatePicker;

/**
 * 查看错误日志。
 * 将错误记录筛选与单条异常详情放在同一页面。
 */
const ErrorLogPage: React.FC = () => {
  const canAction = useMenuAccess('/log/error');
  const view = useRecordView<ErrorLogItem>();
  const detail = view.data;
  const [searchForm] = Form.useForm<{
    // 请求发生时间。
    requestTime?: [Dayjs, Dayjs];
  }>();
  const actionRef = useRef<ActionType | undefined>(undefined);
  const [query, setQuery] = useState<{
    // 查询起始时间。
    begin?: string;
    // 查询结束时间。
    end?: string;
  }>(() => ({
    begin: dayjs().add(-7, 'day').format('YYYY-MM-DD'),
    end: dayjs().format('YYYY-MM-DD'),
  }));

  /**
   * 查询当前列表。
   * 根据表单条件刷新匹配记录。
   */
  const handleSearch = async () => {
    const values = await searchForm.validateFields();
    setQuery({
      begin: values.requestTime?.[0]?.format('YYYY-MM-DD'),
      end: values.requestTime?.[1]?.format('YYYY-MM-DD'),
    });
  };

  /**
   * 重置查询条件。
   * 清空表单筛选后重新加载列表。
   */
  const handleReset = () => {
    searchForm.resetFields();
    setQuery({});
  };

  /**
   * 查看选中记录。
   * 按行标识定位详情并保持只读。
   */
  const handleView = async (record: ErrorLogItem) => {
    // 无标识或未授权时不打开错误详情。
    if (!record.id || !canAction('read')) return;
    await view.read(record.id, async () => {
      // 请求前核对异常详情读取权限。
      if (!canAction('read')) throw new Error('无权限');
      const result = await getErrorLog(record.id);

      // 权限撤销后不显示返回的错误信息。
      if (!canAction('read')) throw new Error('权限已变更');
      return result;
    });
  };

  const columns: ProColumns<ErrorLogItem>[] = [
    textColumn<ErrorLogItem>('类名', 'className', 180),
    textColumn<ErrorLogItem>('异常描述', 'exDesc', 240),
    textColumn<ErrorLogItem>('请求 IP', 'ip', 160),
    textColumn<ErrorLogItem>('方法名', 'method', 180),
    textColumn<ErrorLogItem>('方法参数', 'params', 240),
    textColumn<ErrorLogItem>('记录时间', 'requestTime', 200),
    {
      ...textColumn<ErrorLogItem>('请求耗时', 'spendTime', 110),
      align: 'right',
    },
    {
      title: '操作',
      ...actionColumn(180),
      render: (_, record) => (
        <ActionGroup>
          {canAction('read') && (
            <Button
              type="link"
              size="small"
              disabled={!canAction('read')}
              onClick={() => void handleView(record)}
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
      <div className="eva-ribbon">
        <Form
          className="eva-table-search"
          form={searchForm}
          layout="inline"
          initialValues={{
            requestTime: [dayjs().add(-7, 'day'), dayjs()],
          }}
        >
          <Row align="middle">
            <Form.Item label="操作时间" name="requestTime">
              <RangePicker />
            </Form.Item>
            <Form.Item>
              {canAction('list') && (
                <Button
                  type="primary"
                  disabled={!canAction('list')}
                  onClick={handleSearch}
                >
                  查询
                </Button>
              )}
              <Divider type="vertical" />
              <Button onClick={handleReset}>重置</Button>
            </Form.Item>
          </Row>
        </Form>
      </div>
      <div className="eva-body">
        <ProTable<ErrorLogItem>
          className="eva-page-pro-table"
          tableClassName="eva-page-table"
          scroll={{ x: 1490, y: '100%' }}
          onRow={(record) => viewRow(() => void handleView(record))}
          defaultSize="small"
          actionRef={actionRef}
          columns={columns}
          rowKey="id"
          search={false}
          bordered
          params={query}
          request={async (params) => {
            // 未获授权时不查询错误日志。
            if (!canAction('list'))
              return { data: [], total: 0, success: false };
            const res = await queryErrorLogs({ ...query, ...params });

            // 返回前复核错误日志列表权限。
            if (!canAction('list'))
              return { data: [], total: 0, success: false };
            return {
              data: res?.data ?? [],
              total: res?.total ?? 0,
              success: res?.success ?? true,
            };
          }}
        />
      </div>

      <Drawer
        closable={{ placement: 'end' }}
        open={view.open && canAction('read')}
        width={600}
        onClose={view.close}
        title="错误日志明细"
        destroyOnHidden
      >
        {view.loading ? (
          <Spin description="加载中...">
            <div style={{ minHeight: 100 }} />
          </Spin>
        ) : view.error ? (
          <Alert type="error" showIcon title={view.error} />
        ) : (
          detail && (
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="记录时间">
                {detail.requestTime}
              </Descriptions.Item>
              <Descriptions.Item label="请求耗时">
                {detail.spendTime}
              </Descriptions.Item>
              <Descriptions.Item label="类名">
                {detail.className}
              </Descriptions.Item>
              <Descriptions.Item label="请求 IP">{detail.ip}</Descriptions.Item>
              <Descriptions.Item label="方法名">
                {detail.method}
              </Descriptions.Item>
              <Descriptions.Item label="方法参数">
                {detail.params}
              </Descriptions.Item>
              <Descriptions.Item label="异常描述">
                {detail.exDesc}
              </Descriptions.Item>
            </Descriptions>
          )
        )}
      </Drawer>
    </PageContainer>
  );
};

export default ErrorLogPage;
