import { history } from '@umijs/max';
import type { App } from 'antd';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

interface LeaveGuardOptions {
  // 当前编辑上下文标识。
  identity: string;
  // 是否存在未保存变更。
  dirty: boolean;
  // 是否有操作尚未完成。
  busy: boolean;
  // 检查是否正在提交的方法。
  isBusy: () => boolean;
  // 关闭当前窗口的回调。
  onClose: () => void;
  // 清除修改标记的回调。
  onClean: () => void;
  // 操作被拦截时的提示方法。
  onBlocked: () => void;
  // 确认对话框实例。
  modal: ReturnType<typeof App.useApp>['modal'];
}

/**
 * 仅保护当前用户表单，确认放弃后解除阻断再重试原导航。
 * 协调窗口关闭、页面离开与异步保存。
 */
export default function useLeaveGuard(options: LeaveGuardOptions) {
  const latest = useRef(options);
  const session = useMemo(() => ({}), [options.identity]);
  const activeSession = useRef<object | null>(null);
  const detach = useRef<(() => void) | null>(null);
  const confirmation = useRef<{
    // 关闭当前确认窗口的方法。
    destroy: () => void;
  } | null>(null);

  useLayoutEffect(() => {
    latest.current = options;
  });
  useLayoutEffect(() => {
    activeSession.current = session;
    return () => {
      activeSession.current = null;
      detach.current?.();
      detach.current = null;
      confirmation.current?.destroy();
      confirmation.current = null;
    };
  }, [session]);

  /**
   * 核对当前编辑上下文。
   * 防止已切换记录的请求继续更新界面。
   */
  const isCurrent = () => activeSession.current === session;

  /**
   * 解除离开保护。
   * 移除当前表单的导航拦截并清除未保存标记。
   */
  const release = () => {
    // 已失效的窗口不能释放新表单的保护。
    if (!isCurrent()) return;
    detach.current?.();
    detach.current = null;
    latest.current.onClean();
  };

  /**
   * 确认离开表单。
   * 存在未保存修改时先处理离开确认。
   */
  const attemptLeave = (leave: () => void) => {
    // 仅当前窗口能够发起离开流程。
    if (!isCurrent()) return;

    // 上传或保存中先提示等待。
    if (latest.current.isBusy()) {
      latest.current.onBlocked();
      return;
    }

    // 没有未保存更改时直接放行。
    if (!latest.current.dirty) {
      release();
      leave();
      return;
    }

    // 避免重复显示放弃更改的确认窗口。
    if (confirmation.current) return;
    confirmation.current = latest.current.modal.confirm({
      title: '放弃未保存的修改？',
      okText: '放弃修改',
      cancelText: '继续编辑',
      onCancel: () => {
        // 只在原编辑上下文中清除确认标记。
        if (isCurrent()) confirmation.current = null;
      },
      onOk: () => {
        // 弹出确认后可能开始上传/保存，或已切换、卸载表单。
        if (!isCurrent()) return;
        confirmation.current = null;

        // 等待确认期间开始保存则暂停离开。
        if (latest.current.isBusy()) {
          latest.current.onBlocked();
          return;
        }
        release();
        leave();
      },
    });
  };

  useEffect(() => {
    // 无需保护时不注册浏览器拦截。
    if (!options.dirty && !options.busy) return;

    /**
     * 拦截页面离开。
     * 让浏览器提示用户保护未保存的修改。
     */
    const beforeUnload = (event: BeforeUnloadEvent) => {
      // 只在存在未保存或处理中内容时提示。
      if (latest.current.dirty || latest.current.isBusy()) {
        event.preventDefault();
        // 浏览器仅允许原生离开提示，不指定自定义提示文本。
        event.returnValue = '';
      }
    };
    const unblock = history.block((transition) =>
      attemptLeave(transition.retry),
    );

    /**
     * 移除离开保护。
     * 在本次编辑结束时清理监听及关联状态。
     */
    const cleanup = () => {
      unblock();
      window.removeEventListener('beforeunload', beforeUnload);
    };
    detach.current = cleanup;
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      cleanup();

      // 避免旧窗口解除新窗口的监听。
      if (detach.current === cleanup) detach.current = null;
    };
  }, [options.identity, options.dirty, options.busy]);

  return {
    isCurrent,
    release,
    requestClose: () => attemptLeave(() => latest.current.onClose()),
  };
}
