import type { RequestOptions } from '@@/plugin-request/request';
import { describe, expect, it } from 'vitest';
import { errorConfig } from './requestErrorConfig';

const apply = errorConfig.requestInterceptors?.[0] as (
  options: RequestOptions,
) => RequestOptions;

describe('浏览器凭据边界', () => {
  it.each(['post', 'put', 'patch', 'delete'])(
    '同源 API %s 携带 Cookie 和防伪造头',
    (method) => {
      const config = apply({
        method,
        url: '/api/sys/example',
        data: { name: ' value ' },
      });
      expect(config.withCredentials).toBe(true);
      expect(config.headers?.['X-EVA-Request']).toBe('1');
      expect(config.headers).not.toHaveProperty('Authorization');
      expect(config.data).toEqual({ name: 'value' });
    },
  );
  it('上传保留 FormData 和取消信号，浏览器生成 multipart boundary', () => {
    const data = new FormData();
    data.append(
      'file',
      new File(['fixture'], 'avatar.png', { type: 'image/png' }),
    );
    const signal = new AbortController().signal;
    const config = apply({
      url: '/api/upload/file',
      method: 'POST',
      data,
      signal,
    });
    expect(config.data).toBe(data);
    expect(config.signal).toBe(signal);
    expect(config.withCredentials).toBe(true);
    expect(config.headers?.['X-EVA-Request']).toBe('1');
    expect(config.headers?.['Content-Type']).toBeUndefined();
  });
  it.each([
    { url: 'https://other.invalid/api/foo' },
    { url: '/static/file' },
    { url: '//other.invalid/api/test' },
    { url: '/api/foo', baseURL: 'https://other.invalid' },
  ])('外部地址与非 API 路径不启用跨域 Cookie', (target) => {
    const config = apply({ ...target, method: 'POST', withCredentials: true });
    expect(config.withCredentials).toBe(false);
    expect(config.headers?.['X-EVA-Request']).toBeUndefined();
  });
});
