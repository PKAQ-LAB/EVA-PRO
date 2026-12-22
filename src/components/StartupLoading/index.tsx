import { Button, Result } from 'antd';
import React from 'react';
import PageLoading from '../PageLoading';

/**
 * 展示应用接管首屏后的身份初始化进度。
 * 只在启动过慢或离线时提供手动刷新，不主动重发请求。
 */
export default function StartupLoading() {
  const [slow, setSlow] = React.useState(false);
  const [offline, setOffline] = React.useState(
    () => navigator.onLine === false,
  );

  React.useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 12000);
    /**
     * 跟踪启动期间的连接变化。
     * 断网时立即告知用户，恢复后仍允许等待当前校验。
     */
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('offline', update);
      window.removeEventListener('online', update);
    };
  }, []);

  // 正常启动时使用与页面一致的加载动画。
  if (!slow && !offline) return <PageLoading />;
  return (
    <Result
      status="warning"
      title={offline ? '网络连接中断' : '正在验证登录状态，等待时间较长'}
      subTitle="可以继续等待，或检查网络后重新加载。"
      extra={
        <Button type="primary" onClick={() => window.location.reload()}>
          重新加载
        </Button>
      }
    />
  );
}
