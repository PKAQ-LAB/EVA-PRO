import { getIntl } from '@umijs/max';
import { Button, Card, Result } from 'antd';
import React from 'react';

/**
 * 识别分包加载失败。
 * 根据异常特征区分资源加载错误和页面执行错误。
 */
function isChunkLoadError(error: Error): boolean {
  return (
    error.name === 'ChunkLoadError' ||
    /(?:loading|failed to load) (?:css )?chunk/i.test(error.message) ||
    /Failed to fetch dynamically imported module/i.test(error.message)
  );
}

/**
 * 选择错误页提示。
 * 结合联网状态和异常类型选择对应的国际化文案。
 */
function getSubTitleId(isChunkError: boolean, isOffline: boolean): string {
  // 普通渲染错误使用独立提示。
  if (!isChunkError) return 'app.error.render.description';
  return isOffline
    ? 'app.error.chunk.description.offline'
    : 'app.error.chunk.description.online';
}

/**
 * 显示页面故障提示。
 * 根据错误状态提供可用的恢复操作。
 */
function renderErrorFallback(
  error: Error,
  isOnline: boolean,
  onRetry: () => void,
  onReload: () => void,
) {
  const intl = getIntl();
  const isOffline = !isOnline;
  const isChunkError = isChunkLoadError(error);

  return (
    <Card variant="borderless" style={{ margin: 24 }}>
      <Result
        status="error"
        title={intl.formatMessage({
          id: isChunkError ? 'app.error.chunk.title' : 'app.error.render.title',
          defaultMessage: isChunkError
            ? 'Failed to load page'
            : 'Something went wrong',
        })}
        subTitle={intl.formatMessage({
          id: getSubTitleId(isChunkError, isOffline),
          defaultMessage:
            isChunkError && isOffline
              ? 'Your network connection has been lost. Please check your connection and reload.'
              : isChunkError
                ? 'Page resources failed to load. Please reload and try again.'
                : 'Sorry, an error occurred on this page. Please reload or go back to the home page.',
        })}
        extra={[
          isChunkError && (
            <Button type="primary" key="retry" onClick={onRetry}>
              {intl.formatMessage({
                id: 'app.error.retry',
                defaultMessage: 'Retry',
              })}
            </Button>
          ),
          <Button
            type={isChunkError ? 'default' : 'primary'}
            key="reload"
            onClick={onReload}
          >
            {intl.formatMessage({
              id: 'app.error.reload',
              defaultMessage: 'Reload Page',
            })}
          </Button>,
          <Button href="/" key="home">
            {intl.formatMessage({
              id: 'app.error.home',
              defaultMessage: 'Back Home',
            })}
          </Button>,
        ].filter(Boolean)}
      />
    </Card>
  );
}

interface ErrorBoundaryState {
  // 是否捕获渲染异常。
  hasError: boolean;
  // 当前捕获的错误。
  error: Error | null;
  // 当前网络是否在线。
  isOnline: boolean;
  // 已重试次数。
  retryCount: number;
}

/**
 * 隔离子页面的渲染异常。
 * 保留网络状态和错误信息，为加载失败的页面提供重试入口。
 */
export default class ErrorBoundary extends React.Component<
  {
    // 组件承载的子内容。
    children: React.ReactNode;
  },
  ErrorBoundaryState
> {
  // 错误边界的渲染状态。
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    retryCount: 0,
  };

  /**
   * 保存渲染异常。
   * 让错误边界改为展示恢复界面。
   */
  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  /**
   * 监听网络变化。
   * 挂载错误边界后接收浏览器联网和断网通知。
   */
  componentDidMount() {
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
  }

  /**
   * 解除网络监听。
   * 边界卸载后停止接收浏览器事件。
   */
  componentWillUnmount() {
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
  }

  /**
   * 网络恢复回调。
   * 联网后恢复页面可用状态。
   */
  handleOnline = () => {
    this.setState({ isOnline: true });

    // 网络恢复后重新获取加载失败的页面分包。
    if (
      this.state.hasError &&
      this.state.error &&
      isChunkLoadError(this.state.error)
    ) {
      window.location.reload();
    }
  };

  /**
   * 网络断开回调。
   * 网络中断时展示对应的提示。
   */
  handleOffline = () => {
    this.setState({ isOnline: false });
  };

  /**
   * 记录子组件异常。
   * 保留出错组件的上下文，便于追踪渲染失败原因。
   */
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  /**
   * 重试当前页面的入口。
   * 重新尝试渲染发生异常的子页面。
   */
  handleRetry = () => {
    // Incrementing retryCount changes the key on the children fragment,
    // forcing React to unmount and remount all lazy components.
    // This causes React.lazy to re-execute import() for the failed chunk.
    this.setState((prev) => ({
      hasError: false,
      error: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  /**
   * 重新加载页面的入口。
   * 通过重新加载页面获取最新资源。
   */
  handleReload = () => {
    window.location.reload();
  };

  /**
   * 选择边界内容。
   * 发生异常时展示恢复入口，正常时渲染子组件。
   */
  render() {
    // 子组件正常时直接展示原内容。
    if (!this.state.hasError || !this.state.error) {
      return (
        <React.Fragment key={this.state.retryCount}>
          {this.props.children}
        </React.Fragment>
      );
    }
    return renderErrorFallback(
      this.state.error,
      this.state.isOnline,
      this.handleRetry,
      this.handleReload,
    );
  }
}
