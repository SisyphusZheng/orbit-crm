import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import type { ApiEnv } from '../api/context';
import type { Profile } from '../entities/profile';

/** 请求体上限：默认 1MB（inbound 邮件 schema 上限 200KB，留足余量） */
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;
/** 单实例限流：默认 300 次/分钟/IP */
const DEFAULT_RATE_LIMIT_PER_MIN = 300;
const RATE_LIMIT_WINDOW_MS = 60_000;

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

/** 请求体大小限制：超限直接 413，不再读取/解析 body。 */
export function requestBodyLimitMiddleware(): MiddlewareHandler<ApiEnv> {
  const maxSize = positiveInt(process.env.MAX_REQUEST_BODY_BYTES, DEFAULT_MAX_BODY_BYTES);
  return bodyLimit({
    maxSize,
    onError: (c) => c.json({ error: '请求体过大' }, 413),
  }) as unknown as MiddlewareHandler<ApiEnv>;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const globalStore = globalThis as unknown as {
  __crmRateBuckets?: Map<string, RateBucket>;
};

function buckets(): Map<string, RateBucket> {
  if (!globalStore.__crmRateBuckets) globalStore.__crmRateBuckets = new Map<string, RateBucket>();
  return globalStore.__crmRateBuckets;
}

/**
 * 朴素内存滑动窗口限流。
 * Workers 多 isolate 下是「尽力而为」：真正的边缘防刷需要配合 Cloudflare WAF rate limiting rule；
 * 这里先把 Node 部署与单 isolate 的滥用面挡住（尤其是发信端点）。
 */
export function rateLimitMiddleware(): MiddlewareHandler<ApiEnv> {
  const limit = positiveInt(process.env.RATE_LIMIT_PER_MIN, DEFAULT_RATE_LIMIT_PER_MIN);
  return createMiddleware<ApiEnv>(async (c, next) => {
    const now = Date.now();
    const store = buckets();
    if (store.size > 5000) {
      for (const [key, bucket] of store) {
        if (bucket.resetAt <= now) store.delete(key);
      }
    }
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    const clientKey = c.req.header('cf-connecting-ip') ?? forwarded ?? 'local';
    const current = store.get(clientKey);
    if (!current || current.resetAt <= now) {
      store.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    } else if (current.count >= limit) {
      c.header('Retry-After', '60');
      return c.json({ error: '请求过于频繁，请稍后再试' }, 429);
    } else {
      current.count += 1;
    }
    await next();
  });
}

/**
 * 统一请求日志：requestId（透传 X-Request-Id）+ 方法/路径/状态/耗时/profileId。
 * 输出 JSON 单行，便于 Cloudflare Workers Logs / 日志采集按字段检索。
 */
export function requestLogMiddleware(): MiddlewareHandler<ApiEnv> {
  return createMiddleware<ApiEnv>(async (c, next) => {
    const startedAt = Date.now();
    const requestId = c.req.header('x-request-id') ?? crypto.randomUUID();
    c.set('requestId', requestId);
    c.header('x-request-id', requestId);
    try {
      await next();
    } finally {
      const profile: Profile | undefined = c.get('profile');
      console.log(
        JSON.stringify({
          level: 'info',
          event: 'http.request',
          requestId,
          method: c.req.method,
          path: c.req.path,
          status: c.res.status,
          durationMs: Date.now() - startedAt,
          profileId: profile?.id ?? null,
        }),
      );
    }
  });
}
