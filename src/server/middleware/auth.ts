import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { repository, type DbExecutor } from '../db/executor';
import { isUuid } from '../api/schemas';
import { DEV_USER_EMAIL, DEV_USER_ID } from '../domain/workspace-constants';
import { isLocalDevelopment, runtimeEnv } from '../env';
import { Profile } from '../entities/profile';
import { AppError } from '../errors';
import type { ApiEnv } from '../api/context';
import { demoWorkspaceForProfile, readDemoAccountConfig } from './demo-account';

/**
 * 认证策略：
 * - 服务端从运行时读取 `SUPABASE_URL` 和认证密钥，优先使用 `SUPABASE_PUBLISHABLE_KEY`，
 *   兼容 `SUPABASE_SERVICE_ROLE_KEY`。服务端不依赖 `NEXT_PUBLIC_*`
 *   （NEXT_PUBLIC_* 会在构建期内联进 bundle，运行时设置（如 wrangler vars）对已构建产物不生效）。
 * - 部署环境 fail-fast：非本地环境缺少认证配置、或设置 `ALLOW_DEV_BYPASS=true`，任何 API 请求在
 *   进入业务链路前直接 503（`assertRuntimeConfigOrThrow`）。
 * - 注册开关：`ALLOW_SIGNUP` 默认 false，未在 profiles 中登记的新用户返回 403；
 *   profiles 是访问白名单。
 * - 开发直通只在本地生效：`APP_ENV=development`，或非 OpenNext 的 `next dev`（运行时 NODE_ENV=development）。
 *   注意 OpenNext 在 workerd 中会把 NODE_ENV 覆盖成 production，所以本地 preview 必须显式 APP_ENV=development。
 */

const MISSING_AUTH_CONFIG = '缺少 SUPABASE_URL 或认证密钥（SUPABASE_PUBLISHABLE_KEY / SUPABASE_SERVICE_ROLE_KEY）';

function runtimeAuthKey(): string | undefined {
  return runtimeEnv('SUPABASE_PUBLISHABLE_KEY') || runtimeEnv('SUPABASE_SERVICE_ROLE_KEY');
}

export function isAuthConfigured(): boolean {
  return Boolean(runtimeEnv('SUPABASE_URL') && runtimeAuthKey());
}

export function isDevBypassRequested(): boolean {
  return runtimeEnv('ALLOW_DEV_BYPASS') === 'true';
}

/** 单工作区边界：默认关闭注册，只有显式 ALLOW_SIGNUP=true 才允许 auth 用户自动建 profile。 */
export function isSignupAllowed(): boolean {
  return runtimeEnv('ALLOW_SIGNUP') === 'true';
}

let runtimeConfigError: Error | null | undefined;

function validateRuntimeConfig(): void {
  readDemoAccountConfig();
  if (isLocalDevelopment()) return;
  if (isDevBypassRequested()) {
    throw new Error('生产环境禁止设置 ALLOW_DEV_BYPASS=true（开发直通仅允许 APP_ENV=development）');
  }
  if (!isAuthConfigured()) {
    throw new Error(`生产环境${MISSING_AUTH_CONFIG}，拒绝启动认证链`);
  }
}

/**
 * 请求前置 fail-fast：配置错误时所有 API 返回 503，并只在首次检查时打一条 fatal 日志。
 * 放在请求入口而不是模块顶层，避免 `next build`/OpenNext 打包阶段 import 路由模块时误炸构建。
 */
export function assertRuntimeConfigOrThrow(): void {
  if (runtimeConfigError === undefined) {
    try {
      validateRuntimeConfig();
      runtimeConfigError = null;
    } catch (error) {
      runtimeConfigError = error instanceof Error ? error : new Error(String(error));
      console.error(
        JSON.stringify({
          level: 'fatal',
          event: 'runtime.config.invalid',
          message: runtimeConfigError.message,
        }),
      );
    }
  }
  if (runtimeConfigError) throw new AppError(503, `服务端配置错误：${runtimeConfigError.message}`);
}

let supabase: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  const url = runtimeEnv('SUPABASE_URL');
  const apiKey = runtimeAuthKey();
  if (!url || !apiKey) throw new AppError(503, MISSING_AUTH_CONFIG);
  if (!supabase) {
    supabase = createClient(url, apiKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return supabase;
}

/**
 * 将 Supabase auth 用户同步为本地 profiles 行。
 * `allowCreate=false` 时返回 null（注册关闭），由路由层转成 403。
 * 并发首次登录用 INSERT ... ON CONFLICT DO NOTHING，避免 find→insert 竞态下的主键冲突 500。
 */
export async function syncProfile(
  db: DbExecutor,
  input: { id: string; email: string; name?: string | null },
  options: { allowCreate: boolean },
): Promise<Profile | null> {
  const repo = repository(db, Profile);
  const existing = await repo.findOneBy({ id: input.id });
  if (existing) {
    if (existing.email !== input.email || (input.name && existing.name !== input.name)) {
      existing.email = input.email;
      if (input.name) existing.name = input.name;
      await repo.save(existing);
    }
    return existing;
  }
  if (!options.allowCreate) return null;

  await repo
    .createQueryBuilder()
    .insert()
    .values({ id: input.id, email: input.email, name: input.name ?? null })
    .orIgnore()
    .execute();

  const created = await repo.findOneBy({ id: input.id });
  if (created && input.name && created.name !== input.name) {
    created.name = input.name;
    await repo.save(created);
  }
  return created;
}

/**
 * 验收专用（严格 fail-closed）：仅 `APP_ENV=development` 时允许 `X-Debug-Profile-Id` 替换当前用户，
 * 用于模拟第二个账号。生产/非本地环境完全忽略该头（不读取、不报错、不影响认证结果）。
 */
async function applyDebugProfileOverride(c: Context<ApiEnv>, db: DbExecutor): Promise<void> {
  if (runtimeEnv('APP_ENV') !== 'development') return;
  const raw = c.req.header('x-debug-profile-id');
  if (!raw) return;
  if (!isUuid(raw)) throw AppError.badRequest('X-Debug-Profile-Id 非法');
  if (c.get('profile').id === raw) return;
  const debugProfile = await syncProfile(
    db,
    { id: raw, email: `debug-${raw}@local.crm`, name: `Debug ${raw.slice(0, 8)}` },
    { allowCreate: true },
  );
  if (!debugProfile) throw new AppError(500, '调试用户初始化失败');
  c.set('profile', debugProfile);
}

export const authMiddleware = createMiddleware<ApiEnv>(async (c, next) => {
  const db = c.get('db');

  if (isAuthConfigured()) {
    const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) throw AppError.unauthorized();
    const { data, error } = await getSupabase().auth.getUser(token);
    if (error || !data.user?.email) throw AppError.unauthorized();
    const profile = await syncProfile(
      db,
      {
        id: data.user.id,
        email: data.user.email,
        name: (data.user.user_metadata?.full_name as string | undefined) ?? null,
      },
      { allowCreate: isSignupAllowed() },
    );
    if (!profile) throw AppError.forbidden('注册已关闭：请联系管理员开通账号');
    c.set('profile', profile);
  } else if (isLocalDevelopment()) {
    const profile = await syncProfile(
      db,
      { id: DEV_USER_ID, email: DEV_USER_EMAIL, name: 'Dev User' },
      { allowCreate: true },
    );
    if (!profile) throw new AppError(500, '本地开发用户初始化失败');
    c.set('profile', profile);
  } else {
    // 正常不可达：assertRuntimeConfigOrThrow 已在请求前置拦截
    throw new AppError(503, MISSING_AUTH_CONFIG);
  }

  const demoWorkspaceId = demoWorkspaceForProfile(c.var.profile.id);
  if (!demoWorkspaceId) await applyDebugProfileOverride(c, db);
  c.set('demoWorkspaceId', demoWorkspaceId ?? demoWorkspaceForProfile(c.var.profile.id));
  await next();
});
