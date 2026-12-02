import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { acquireRequestDataSource, checkDatabaseReady } from '../db/data-source';
import { AppError } from '../errors';
import type { ApiEnv } from './context';
import { assertRuntimeConfigOrThrow, authMiddleware } from '../middleware/auth';
import { workspaceMiddleware } from '../middleware/workspace';
import {
  rateLimitMiddleware,
  requestBodyLimitMiddleware,
  requestLogMiddleware,
} from '../middleware/security';
import { activitiesRouter } from './routes/activities';
import { companiesRouter } from './routes/companies';
import { contractsRouter } from './routes/contracts';
import { dashboardRouter } from './routes/dashboard';
import { emailsRouter } from './routes/emails';
import { favoritesRouter } from './routes/favorites';
import { leadsRouter } from './routes/leads';
import { meRouter } from './routes/me';
import { notesRouter } from './routes/notes';
import { opportunitiesRouter } from './routes/opportunities';
import { peopleRouter } from './routes/people';
import { pipelineRouter } from './routes/pipeline';
import { searchRouter } from './routes/search';
import { tasksRouter } from './routes/tasks';
import { webhooksRouter } from './routes/webhooks';
import { workspaceInvitationsRouter } from './routes/workspace-invitations';
import { workspacesRouter } from './routes/workspaces';

const app = new Hono<ApiEnv>().basePath('/api');

/**
 * 存活/就绪探针注册在所有中间件之前：不鉴权、不做 body/限流/DB 生命周期管理。
 * - /health：纯进程存活（liveness），任何外部依赖挂掉都返回 200；
 * - /ready：运行时配置断言 + SELECT 1（1.5s 超时），失败 503（readiness）。
 */
app.get('/health', (c) => c.json({ ok: true }));
app.get('/ready', async (c) => {
  try {
    assertRuntimeConfigOrThrow();
    await checkDatabaseReady();
    return c.json({ ok: true });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'ready.failed',
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return c.json({ ok: false, error: '服务未就绪' }, 503);
  }
});

// 请求级：结构化日志（requestId）→ body 上限 → 限流
app.use('*', requestLogMiddleware());
app.use('*', requestBodyLimitMiddleware());
app.use('*', rateLimitMiddleware());
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  await next();
});

// 每请求数据源（Workers 每请求建/销毁，Node 单例复用）+ 认证（webhooks 由各自密钥保护）
app.use('*', async (c, next) => {
  // 部署环境配置错误前置 fail-fast：不进入 DB/业务链路
  assertRuntimeConfigOrThrow();
  const { db, release } = await acquireRequestDataSource();
  c.set('db', db);
  try {
    if (c.req.path.startsWith('/api/webhooks/')) {
      await next();
    } else {
      await authMiddleware(c, next);
    }
  } finally {
    await release();
  }
});

// 工作区上下文（auth 之后）：X-Workspace-Id / 缺省首个 membership；业务路由全部依赖 c.var.workspace
app.use('*', workspaceMiddleware);

app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json({ error: err.message }, err.status as ContentfulStatusCode);
  }
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'unhandled.error',
      requestId: c.var.requestId ?? null,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    }),
  );
  return c.json({ error: '服务器内部错误' }, 500);
});

app.notFound((c) => c.json({ error: '接口不存在' }, 404));

app.route('/me', meRouter);
app.route('/workspaces', workspacesRouter);
app.route('/workspace-invitations', workspaceInvitationsRouter);
app.route('/companies', companiesRouter);
app.route('/contracts', contractsRouter);
app.route('/people', peopleRouter);
app.route('/leads', leadsRouter);
app.route('/opportunities', opportunitiesRouter);
app.route('/pipeline-stages', pipelineRouter);
app.route('/notes', notesRouter);
app.route('/tasks', tasksRouter);
app.route('/activities', activitiesRouter);
app.route('/favorites', favoritesRouter);
app.route('/dashboard', dashboardRouter);
app.route('/search', searchRouter);
app.route('/emails', emailsRouter);
app.route('/webhooks', webhooksRouter);

export { app };
