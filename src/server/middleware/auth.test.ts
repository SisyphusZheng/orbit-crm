import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiEnv } from '../api/context';

vi.mock('../entities/profile', () => ({ Profile: class Profile {} }));

/**
 * 认证配置的「fail-fast」行为测试。
 * auth.ts 在模块级缓存了配置校验结果，因此每个用例都要 resetModules 后动态 import。
 */
async function loadAuth() {
  vi.resetModules();
  const mod = await import('@/server/middleware/auth');
  return mod;
}

beforeEach(() => {
  vi.stubEnv('APP_ENV', '');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', '');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
  vi.stubEnv('ALLOW_DEV_BYPASS', '');
  vi.stubEnv('ALLOW_SIGNUP', '');
  vi.stubEnv('DEMO_PROFILE_ID', '');
  vi.stubEnv('DEMO_WORKSPACE_ID', '');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('认证配置开关', () => {
  it('isAuthConfigured 需要运行时 URL 和一种运行时密钥', async () => {
    const auth = await loadAuth();
    expect(auth.isAuthConfigured()).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://frontend.example.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'frontend-key');
    expect(auth.isAuthConfigured()).toBe(false);

    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    expect(auth.isAuthConfigured()).toBe(false);

    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture');
    expect(auth.isAuthConfigured()).toBe(true);

    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
    expect(auth.isAuthConfigured()).toBe(true);
  });

  it('ALLOW_DEV_BYPASS / ALLOW_SIGNUP 只认字符串 true', async () => {
    const auth = await loadAuth();
    expect(auth.isDevBypassRequested()).toBe(false);
    expect(auth.isSignupAllowed()).toBe(false);

    vi.stubEnv('ALLOW_DEV_BYPASS', '1');
    vi.stubEnv('ALLOW_SIGNUP', 'yes');
    expect(auth.isDevBypassRequested()).toBe(false);
    expect(auth.isSignupAllowed()).toBe(false);

    vi.stubEnv('ALLOW_DEV_BYPASS', 'true');
    vi.stubEnv('ALLOW_SIGNUP', 'true');
    expect(auth.isDevBypassRequested()).toBe(true);
    expect(auth.isSignupAllowed()).toBe(true);
  });
});

describe('assertRuntimeConfigOrThrow（生产 fail-fast）', () => {
  it('本地开发（APP_ENV=development）不强制配置', async () => {
    vi.stubEnv('APP_ENV', 'development');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).not.toThrow();
  });

  it('生产缺少 Supabase 配置 → 503', async () => {
    vi.stubEnv('APP_ENV', 'production');
    const auth = await loadAuth();
    const { AppError } = await import('@/server/errors');
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(AppError);
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(expect.objectContaining({
      status: 503,
      message: expect.stringMatching(/缺少 SUPABASE_URL.*SUPABASE_PUBLISHABLE_KEY.*SUPABASE_SERVICE_ROLE_KEY/),
    }));
  });

  it('生产设置 ALLOW_DEV_BYPASS=true → 503（禁止裸奔）', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
    vi.stubEnv('ALLOW_DEV_BYPASS', 'true');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(/ALLOW_DEV_BYPASS/);
  });

  it.each(['SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SERVICE_ROLE_KEY'])('生产配置齐全（%s）→ 放行', async (key) => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv(key, 'runtime-key');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).not.toThrow();
  });

  it('生产演示账号配置不完整 → 503', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('SUPABASE_URL', 'https://auth.example.test');
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'fixture-key');
    vi.stubEnv('DEMO_PROFILE_ID', 'fb57aa5f-6ec5-46ce-827c-27a66019a3c4');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(expect.objectContaining({
      status: 503, message: expect.stringMatching(/DEMO_PROFILE_ID.*DEMO_WORKSPACE_ID/),
    }));
  });

  it('校验结果缓存：配置错误只在首次判定时打日志', async () => {
    vi.stubEnv('APP_ENV', 'production');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow();
    const firstCalls = vi.mocked(console.error).mock.calls.length;
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow();
    expect(vi.mocked(console.error).mock.calls.length).toBe(firstCalls);
  });
});

describe('Supabase Auth 请求', () => {
  it.each([
    { publishable: 'sb_publishable_fixture', legacy: '', expected: 'sb_publishable_fixture' },
    { publishable: 'sb_publishable_fixture', legacy: 'legacy-fixture', expected: 'sb_publishable_fixture' },
    { publishable: '', legacy: 'legacy-fixture', expected: 'legacy-fixture' },
  ])('用运行时密钥 $expected 调用 Auth，保留用户的 Bearer token', async ({ publishable, legacy, expected }) => {
    const url = 'https://auth.example.test';
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('SUPABASE_URL', url);
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', publishable);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', legacy);
    const profile = { id: 'fb57aa5f-6ec5-46ce-827c-27a66019a3c4', email: 'demo@example.test' };
    const authFetch = vi.fn<typeof fetch>(async () => Response.json(profile));
    vi.stubGlobal('fetch', authFetch);

    const auth = await loadAuth();
    const db = {
      getRepository: () => ({ findOneBy: async () => profile }),
    } as unknown as ApiEnv['Variables']['db'];
    const app = new Hono<ApiEnv>()
      .use('*', async (c, next) => { c.set('db', db); await next(); })
      .use('*', auth.authMiddleware)
      .get('/', (c) => c.json(c.var.profile));

    const response = await app.request('/', { headers: { Authorization: 'Bearer user-token-fixture' } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(profile);
    expect(authFetch).toHaveBeenCalledTimes(1);
    const [input, init] = authFetch.mock.calls[0];
    const request = new Request(input, init);
    expect(request.url).toBe(`${url}/auth/v1/user`);
    expect(request.headers.get('apikey')).toBe(expected);
    expect(request.headers.get('authorization')).toBe('Bearer user-token-fixture');
  });
});


describe('演示身份来自服务器核验后的 profile', () => {
  it.each(['production', 'development'])('在 %s 下演示身份不会被调试头替换', async (environment) => {
    const profile = { id: 'fb57aa5f-6ec5-46ce-827c-27a66019a3c4', email: 'demo@example.test' };
    const workspaceId = '94cd0f77-0dab-4143-b50e-1b80d8f8fd3a';
    vi.stubEnv('APP_ENV', environment);
    vi.stubEnv('SUPABASE_URL', 'https://auth.example.test');
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'fixture-key');
    vi.stubEnv('DEMO_PROFILE_ID', profile.id.toUpperCase());
    vi.stubEnv('DEMO_WORKSPACE_ID', workspaceId.toUpperCase());
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(profile)));
    const lookup = vi.fn(async () => profile);
    const db = { getRepository: () => ({ findOneBy: lookup }) } as unknown as ApiEnv['Variables']['db'];
    const { authMiddleware } = await loadAuth();
    const app = new Hono<ApiEnv>()
      .use('*', async (c, next) => { c.set('db', db); await next(); })
      .use('*', authMiddleware)
      .get('/', (c) => c.json({ profileId: c.var.profile.id, workspaceId: c.var.demoWorkspaceId }));
    const response = await app.request('/', { headers: {
      Authorization: 'Bearer fixture',
      'X-Debug-Profile-Id': 'af24412e-cf02-45fd-801e-7ff7517555a0',
    } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ profileId: profile.id, workspaceId });
    expect(lookup).toHaveBeenCalledExactlyOnceWith({ id: profile.id });
  });
});
