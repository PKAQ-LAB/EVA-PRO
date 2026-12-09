import {
  type ActionType,
  PageContainer,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import { useModel } from '@umijs/max';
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
  TextCell,
  textColumn,
} from '@/components/TablePresentation';
import { ownedDictionary } from '@/utils/dictionaryState';
import useMenuAccess from '@/utils/useMenuAccess';
import { type BizLogItem, getBizLog, queryBizLogs } from './service';

const { RangePicker } = DatePicker;

/**
 * 格式化业务日志时间。
 * 将有效时间展示到秒，缺失时显示占位符。
 */
const fmt = (val?: string) =>
  val ? dayjs(val).format('YYYY-MM-DD HH:mm:ss') : '-';

/**
 * 查询业务操作日志。
 * 用筛选条件加载分页记录，按选中记录打开详情。
 */
const BizLogPage: React.FC = () => {
  const canAction = useMenuAccess('/log/biz');
  const view = useRecordView<BizLogItem>();
  const detail = view.data;
  const { initialState } = useModel('@@initialState');
  const [searchForm] = Form.useForm<{
    // 业务操作发生时间。
    operateDatetime?: [Dayjs, Dayjs];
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
      begin: values.operateDatetime?.[0]?.format('YYYY-MM-DD'),
      end: values.operateDatetime?.[1]?.format('YYYY-MM-DD'),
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
  const handleView = async (record: BizLogItem) => {
    // 详情必须同时具备记录标识和读取权限。
    if (!record.id || !canAction('read')) return;
    await view.read(record.id, async () => {
      // 请求前核对业务日志读取权限。
      if (!canAction('read')) throw new Error('无权限');
      const result = await getBizLog(record.id);

      // 返回时权限已撤销则丢弃详情。
      if (!canAction('read')) throw new Error('权限已变更');
      return result;
    });
  };
  const operateTypeDict = ownedDictionary(initialState)?.BIZ_OPERATE_TYPE as
    | Record<string, string>
    | undefined;

  /**
   * 解释操作类型。
   * 把业务日志的操作编码转换为显示文本。
   */
  const getOperateTypeText = (value?: string) =>
    value ? (operateTypeDict?.[value] ?? value) : '-';

  const columns: ProColumns<BizLogItem>[] = [
    {
      title: '操作时间',
      dataIndex: 'operateDatetime',
      width: 200,
      ellipsis: { showTitle: false },
      render: (_, r) => <TextCell text={fmt(r.operateDatetime)} />,
    },
    {
      title: '操作类型',
      dataIndex: 'operateType',
      width: 180,
      align: 'center',
      ellipsis: { showTitle: false },
      render: (_, record) => (
        <TextCell text={getOperateTypeText(record.operateType)} />
      ),
    },
    textColumn<BizLogItem>('操作人', 'operator', 180),
    textColumn<BizLogItem>('描述', 'description', 360),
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
              查看明细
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
            operateDatetime: [dayjs().add(-7, 'day'), dayjs()],
          }}
        >
          <Row align="middle">
            <Form.Item label="操作时间" name="operateDatetime">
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
        <ProTable<BizLogItem>
          className="eva-page-pro-table"
          tableClassName="eva-page-table"
          scroll={{ x: 1100, y: '100%' }}
          onRow={(record) => viewRow(() => void handleView(record))}
          defaultSize="small"
          actionRef={actionRef}
          columns={columns}
          rowKey="id"
          search={false}
          bordered
          params={query}
          request={async (params) => {
            // 没有列表权限时不请求业务日志。
            if (!canAction('list'))
              return { data: [], total: 0, success: false };
            const res = await queryBizLogs({ ...query, ...params });

            // 权限变更后不再回填业务日志。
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
        title="业务日志明细"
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
              <Descriptions.Item label="操作时间">
                {fmt(detail.operateDatetime)}
              </Descriptions.Item>
              <Descriptions.Item label="操作人">
                {detail.operator}
              </Descriptions.Item>
              <Descriptions.Item label="操作类型">
                {getOperateTypeText(detail.operateType)}
              </Descriptions.Item>
              <Descriptions.Item label="描述">
                {detail.description}
              </Descriptions.Item>
            </Descriptions>
          )
        )}
      </Drawer>
    </PageContainer>
  );
};

export default BizLogPage;
