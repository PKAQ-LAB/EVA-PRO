import type { RequestOptions } from '@@/plugin-request/request';
import axios, { type AxiosAdapter } from 'axios';
import {
  assertSession,
  logoutPending,
  sessionLeaseMs,
  sessionOccupied,
  sessionWriterKey,
  withSessionLock,
} from './authState';

const trafficKey = 'eva.session.traffic';
const readerPrefix = `${trafficKey}.request.`;
let active = 0;
let rotating: Promise<void> | undefined;

/**
 * 创建独立的临时记录编号。
 * 区分同一毫秒内来自不同标签的请求和轮换。
 */
function trafficId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

/**
 * 尝试在业务空闲时轮换。
 * 独占流量后再申请凭据锁，已有请求时保留到期计划，下次真实交互再尝试。
 */
export async function tryRotation(operation: () => Promise<void>) {
  // 业务共享锁不占用登录退出锁，长上传不会拖住退出。
  if (navigator.locks) {
    return navigator.locks.request(
      trafficKey,
      { mode: 'exclusive', ifAvailable: true },
      async (lock) => {
        // 其他标签正在处理业务或轮换时不排队换号。
        if (lock) await withSessionLock(operation);
      },
    );
  }

  // 非安全上下文只能在同页互斥，并用临时记录避让其他标签。
  if (active || rotating || sessionOccupied(sessionWriterKey)) return;
  rotating = withSessionLock(async () => {
    // 再检查已经登记的业务请求，避免主动打断其他标签。
    for (const key of Object.keys(localStorage)) {
      // 只检查协作页面的业务请求，不读取应用的其他数据。
      if (!key.startsWith(readerPrefix)) continue;
      // 已有请求时暂缓轮换，其余标记为异常关页遗留的过期记录。
      if (sessionOccupied(key)) return;
      localStorage.removeItem(key);
    }
    await operation();
  });
  try {
    await rotating;
  } finally {
    rotating = undefined;
  }
}

/**
 * 保护业务请求实际使用 Cookie 的时间段。
 * 传输成功、失败或取消均先释放共享锁，后续错误处理不在锁内运行。
 */
export function sessionAdapter(
  adapter: RequestOptions['adapter'],
  version: string,
): AxiosAdapter {
  return async (config) => {
    /**
     * 最后一次核对请求归属并发出请求。
     * 等锁时退出、切换账号或取消的操作不得使用新凭据。
     */
    const send = async () => {
      assertSession(version);

      // 主动退出或调用方取消时终止本次发送。
      if (logoutPending()) throw new Error('已退出登录');
      // 取消信号可能在等待凭据切换时触发。
      if (config.signal?.aborted) throw new Error('请求已取消');
      config.cancelToken?.throwIfRequested();
      // 旧版 Axios 和自定义适配器直接提供函数，新版默认提供候选名称。
      const transport =
        typeof adapter === 'function'
          ? adapter
          : (
              axios as typeof axios & {
                getAdapter: (source: RequestOptions['adapter']) => AxiosAdapter;
              }
            ).getAdapter(adapter);
      return transport(config);
    };

    // 共享锁允许多个业务请求并行，只与轮换互斥。
    if (navigator.locks) {
      const options: LockOptions = { mode: 'shared' };

      // 原生取消信号可以直接让等锁中的请求出队。
      if (config.signal instanceof AbortSignal) options.signal = config.signal;
      return navigator.locks.request(trafficKey, options, send);
    }
    const key = readerPrefix + trafficId();
    localStorage.setItem(key, String(Date.now() + sessionLeaseMs));
    active++;
    try {
      const deadline = Date.now() + sessionLeaseMs;

      // 本页和其他标签的换号响应到达前暂缓发送，轮询期间仍可取消。
      while (rotating || sessionOccupied(sessionWriterKey)) {
        // 取消或账号切换时无需继续等待。
        if (config.signal?.aborted) throw new Error('请求已取消');
        // 不允许异常标签持续占用时无限等待或强行发送。
        if (Date.now() >= deadline) throw new Error('等待会话轮换超时');
        assertSession(version);
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      return await send();
    } finally {
      active--;
      localStorage.removeItem(key);
    }
  };
}
