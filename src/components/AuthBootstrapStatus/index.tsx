import { history, useModel } from '@umijs/max';
import { Button, Result } from 'antd';
import React from 'react';
import { outLogin } from '@/services/auth';
import PageLoading from '../PageLoading';

/**
 * 显示会话恢复状态。
 * 在身份确认前展示等待或重试界面。
 */
export default function AuthBootstrapStatus() {
  const { loading, error, refresh } = useModel('@@initialState');

  // 身份仍待确认时保持加载界面。
  if (loading || !error) return <PageLoading />;
  const forbidden =
    (
      error as {
        // 接口原始响应。
        response?: {
          // 请求返回的状态码。
          status?: number;
        };
      }
    ).response?.status === 403;
  return (
    <Result
      status={forbidden ? '403' : 'warning'}
      title={forbidden ? '暂无访问权限' : '暂时无法验证登录状态'}
      subTitle={
        forbidden
          ? '当前账号没有访问权限，请联系管理员。'
          : '请检查网络或稍后重试，当前登录信息已保留。'
      }
      extra={
        <>
          <Button type="primary" onClick={() => void refresh()}>
            重试
          </Button>
          <Button
            onClick={() => {
              void outLogin().catch(() => {});
              history.replace('/user/login');
              void refresh();
            }}
          >
            退出登录
          </Button>
        </>
      }
    />
  );
}
