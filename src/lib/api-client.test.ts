import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  api,
  buildQuery,
  extractApiErrorMessage,
} from '@/lib/api-client';

describe('extractApiErrorMessage', () => {
  it('AppError 形态 { error: string } 直接返回', () => {
    expect(extractApiErrorMessage({ error: '公司不存在' }, 404)).toBe('公司不存在');
  });

  it('zValidator 的 ZodError 形态：取第一条 issue 并带字段路径', () => {
    const payload = {
      success: false,
      error: {
        name: 'ZodError',
        issues: [
          { message: '公司名称必填', path: ['name'] },
          { message: '规模超限', path: ['employees'] },
        ],
      },
    };
    expect(extractApiErrorMessage(payload, 400)).toBe('name: 公司名称必填');
  });

  it('兼容 { error: { issues } } 与顶层 issues', () => {
    expect(
      extractApiErrorMessage({ error: { issues: [{ message: '非法 ID', path: ['targetId'] }] } }, 400),
    ).toBe('targetId: 非法 ID');
    expect(extractApiErrorMessage({ issues: [{ message: '必填', path: [] }] }, 400)).toBe('必填');
  });

  it('回退到 message 字段，再回退到状态码文案', () => {
    expect(extractApiErrorMessage({ message: 'boom' }, 500)).toBe('boom');
    expect(extractApiErrorMessage(null, 418)).toBe('请求失败（418）');
    expect(extractApiErrorMessage('<html>', 502)).toBe('请求失败（502）');
  });
});

describe('buildQuery', () => {
  it('跳过空值并正确编码', () => {
    expect(buildQuery({ page: 1, search: '', sortBy: undefined, order: null })).toBe('?page=1');
    expect(buildQuery({ q: 'a b&c' })).toBe('?q=a+b%26c');
    expect(buildQuery({})).toBe('');
  });
});

describe('api()', () => {
  const fetchMock = vi.fn<typeof fetch>();

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(): void {
    vi.stubGlobal('fetch', fetchMock);
  }

  it('成功响应返回 JSON，并请求 /api 前缀', async () => {
    stubFetch();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: '1' }), { status: 200 }));
    await expect(api<{ id: string }>('/companies/1')).resolves.toEqual({ id: '1' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/companies/1');
  });

  it('204 与空 body 都返回 undefined', async () => {
    stubFetch();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api('/companies/1', { method: 'DELETE' })).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }));
    await expect(api('/favorites')).resolves.toBeUndefined();
  });

  it('400 抛出 ApiError，message 为可读中文而非 [object Object]', async () => {
    stubFetch();
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: { name: 'ZodError', issues: [{ message: '公司名称必填', path: ['name'] }] },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await expect(api('/companies', { method: 'POST' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'name: 公司名称必填',
    });
  });

  it('服务器返回非 JSON 的 200 视为非法响应', async () => {
    stubFetch();
    fetchMock.mockResolvedValue(new Response('not-json', { status: 200 }));
    await expect(api('/health')).rejects.toBeInstanceOf(ApiError);
  });

  it('网络异常包装为 status 0 的 ApiError', async () => {
    stubFetch();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api('/companies')).rejects.toMatchObject({
      status: 0,
      message: '网络请求失败，请检查网络后重试',
    });
  });
});
