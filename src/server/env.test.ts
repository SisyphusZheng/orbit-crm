import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLocalDevelopment, isProductionRuntime, runtimeEnv } from '@/server/env';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('runtimeEnv', () => {
  it('透传 process.env', () => {
    vi.stubEnv('ORBIT_TEST_KEY', 'value');
    expect(runtimeEnv('ORBIT_TEST_KEY')).toBe('value');
    expect(runtimeEnv('ORBIT_TEST_MISSING')).toBeUndefined();
  });
});

describe('isLocalDevelopment', () => {
  it('APP_ENV 优先：development 视为本地，其余视为非本地', () => {
    vi.stubEnv('APP_ENV', 'development');
    vi.stubEnv('NODE_ENV', 'production');
    expect(isLocalDevelopment()).toBe(true);

    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('NODE_ENV', 'development');
    expect(isLocalDevelopment()).toBe(false);
  });

  it('没有 APP_ENV 时回退 NODE_ENV（next dev）', () => {
    vi.stubEnv('APP_ENV', '');
    vi.stubEnv('NODE_ENV', 'development');
    expect(isLocalDevelopment()).toBe(true);

    vi.stubEnv('NODE_ENV', 'test');
    expect(isLocalDevelopment()).toBe(false);
  });

  it('isProductionRuntime 与 isLocalDevelopment 互斥', () => {
    vi.stubEnv('APP_ENV', 'development');
    expect(isProductionRuntime()).toBe(false);
    vi.stubEnv('APP_ENV', 'production');
    expect(isProductionRuntime()).toBe(true);
  });
});
