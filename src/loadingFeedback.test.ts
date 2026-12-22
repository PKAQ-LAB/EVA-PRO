import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const script = readFileSync('public/scripts/loading.js', 'utf8');

/**
 * 运行页面直接引入的真实占位脚本。
 * 共享测试页面的事件和 DOM，让测试覆盖入口执行顺序和卸载。
 */
function startLoading() {
  runInNewContext(script, { document, window, MutationObserver, URL });
}

/**
 * 模拟解析到应用根节点。
 * 允许传入已挂载内容，检查加载脚本迟到时能否保护当前页面。
 */
function appendRoot(text = '') {
  const root = document.createElement('div');
  root.id = 'root';
  root.textContent = text;
  document.body.append(root);
  return root;
}

/**
 * 触发资源请求失败。
 * 仅模拟浏览器报告的地址与捕获阶段事件，避免产生实际网络请求。
 */
function failResource(tag: 'script' | 'link' | 'img', address: string) {
  const node = document.createElement(tag);

  // 样式表通过链接标签上报加载错误。
  if (tag === 'link') node.setAttribute('rel', 'stylesheet');
  Object.defineProperty(node, tag === 'link' ? 'href' : 'src', {
    value: new URL(address, window.location.href).href,
  });
  document.body.append(node);
  node.dispatchEvent(new Event('error'));
  node.remove();
}

describe('首屏资源反馈', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(window.location, 'reload').mockImplementation(() => {});
  });

  afterEach(async () => {
    document.querySelector('.startup-placeholder')?.remove();
    document.body.replaceChildren();
    await Promise.resolve();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('脚本先于根节点执行时保留首个资源错误，不暴露地址或自动刷新', async () => {
    startLoading();
    failResource('script', '/umi.hash.js?private=value');
    const retry = document.querySelector('button');
    expect(retry?.hidden).toBe(false);
    expect(document.querySelector('[role="status"]')?.textContent).toContain(
      '页面资源加载失败',
    );
    const root = appendRoot();
    await Promise.resolve();
    vi.advanceTimersByTime(15000);
    expect(root.querySelector('button')).toBe(retry);
    expect(document.querySelectorAll('.startup-placeholder')).toHaveLength(1);
    expect(root.querySelector('[role="status"]')?.textContent).toContain(
      '页面资源加载失败',
    );
    expect(root.textContent).not.toContain('private');
    expect(root.querySelector('button')?.hidden).toBe(false);
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it('头部脚本阻塞正文时仍可在超时后手动刷新', () => {
    const body = document.body;
    body.remove();
    try {
      startLoading();
      vi.advanceTimersByTime(11999);
      expect(document.querySelector('button')).toBeNull();
      vi.advanceTimersByTime(1);
      expect(document.querySelector('[role="status"]')?.textContent).toContain(
        '页面加载时间较长',
      );
      expect(document.getElementById('root')).toBeNull();
      expect(window.location.reload).not.toHaveBeenCalled();
      document.querySelector('button')?.click();
      expect(window.location.reload).toHaveBeenCalledTimes(1);
    } finally {
      document.documentElement.append(body);
    }
  });

  it('断网提示早于根节点，应用已渲染时直接移除临时容器', async () => {
    startLoading();
    window.dispatchEvent(new Event('offline'));
    const retry = document.querySelector('button');
    const host = document.querySelector('.startup-placeholder')?.parentElement;
    expect(host?.textContent).toContain('网络连接中断');
    const root = appendRoot('已渲染的工作区');
    await Promise.resolve();
    expect(host?.isConnected).toBe(false);
    expect(root.textContent).toBe('已渲染的工作区');
    expect(vi.getTimerCount()).toBe(0);
    retry?.click();
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it('忽略图片和外部统计资源，超时后仅在手动操作时刷新一次', () => {
    const root = appendRoot();
    startLoading();
    failResource('img', '/logo.svg');
    failResource('script', 'https://analytics.example.org/gtag.js');
    const retry = root.querySelector('button');
    vi.advanceTimersByTime(11999);
    expect(retry?.hidden).toBe(true);
    expect(root.textContent).toContain('正在加载资源');
    vi.advanceTimersByTime(1);
    expect(root.textContent).toContain('页面加载时间较长');
    expect(retry?.hidden).toBe(false);
    expect(window.location.reload).not.toHaveBeenCalled();
    retry?.click();
    retry?.click();
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it('样式表加载失败或断网时立即反馈，接管后移除定时器和监听', async () => {
    const root = appendRoot();
    const remove = vi.spyOn(window, 'removeEventListener');
    startLoading();
    failResource('link', '/umi.hash.css');
    expect(root.textContent).toContain('页面资源加载失败');
    window.dispatchEvent(new Event('offline'));
    expect(root.textContent).toContain('网络连接中断');
    const retry = root.querySelector('button');
    root.replaceChildren('工作区');
    retry?.click();
    await Promise.resolve();
    expect(remove).toHaveBeenCalledWith('error', expect.any(Function), true);
    expect(remove).toHaveBeenCalledWith('offline', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
    failResource('script', '/later.js');
    expect(root.textContent).toBe('工作区');
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it('迟到的加载脚本不得覆盖已渲染的页面', () => {
    const root = appendRoot('登录');
    startLoading();
    vi.advanceTimersByTime(15000);
    expect(root.textContent).toBe('登录');
    expect(root.querySelector('button')).toBeNull();
  });
});
