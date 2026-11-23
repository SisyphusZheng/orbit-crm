import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 认证配置的「fail-fast」行为测试。
 * auth.ts 在模块级缓存了配置校验结果，因此每个用例都要 resetModules 后动态 import。
 */
async function loadAuth() {
  vi.resetModules();
  const mod = await import('@/server/middleware/auth');
  return mod;
}

async function loadAppError() {
  vi.resetModules();
  return (await import('@/server/errors')).AppError;
}

beforeEach(() => {
  vi.stubEnv('APP_ENV', '');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
  vi.stubEnv('ALLOW_DEV_BYPASS', '');
  vi.stubEnv('ALLOW_SIGNUP', '');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('认证配置开关', () => {
  it('isAuthConfigured 需要 URL + service key 同时存在', async () => {
    let auth = await loadAuth();
    expect(auth.isAuthConfigured()).toBe(false);

    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    auth = await loadAuth();
    expect(auth.isAuthConfigured()).toBe(false);

    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
    auth = await loadAuth();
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
    const [auth, AppError] = await Promise.all([loadAuth(), loadAppError()]);
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(AppError);
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(/缺少 SUPABASE_URL/);
    try {
      auth.assertRuntimeConfigOrThrow();
    } catch (error) {
      expect((error as InstanceType<typeof AppError>).status).toBe(503);
    }
  });

  it('生产设置 ALLOW_DEV_BYPASS=true → 503（禁止裸奔）', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
    vi.stubEnv('ALLOW_DEV_BYPASS', 'true');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).toThrow(/ALLOW_DEV_BYPASS/);
  });

  it('生产配置齐全 → 放行', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
    const auth = await loadAuth();
    expect(() => auth.assertRuntimeConfigOrThrow()).not.toThrow();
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
