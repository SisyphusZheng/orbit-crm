import 'reflect-metadata';
import { Client } from 'pg';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { entities } from './entities';
import { isLocalDevelopment } from '../env';
import { resolveDbConfig } from './runtime-config';
import { bootstrapDefaultWorkspace } from './seed';

/**
 * 数据源生命周期按运行时区分：
 * - Workers（workerd）：pg 的 TCP socket 与「创建它的请求」绑定，请求结束即回收，跨请求复用必然拿到
 *   死连接。因此每次请求 createRequestDataSource()，请求结束 destroy()。
 * - Node（next dev / next start）：单进程内复用同一个 DataSource（连接池 + 实体元数据只初始化一次），
 *   否则每个请求都重建 TypeORM metadata + 连接池（旧实现每请求 2 个网络往返的一部分）。
 */
export const IS_WORKERS_RUNTIME =
  typeof globalThis.navigator !== 'undefined' && globalThis.navigator.userAgent === 'Cloudflare-Workers';

function buildOptions(config: Awaited<ReturnType<typeof resolveDbConfig>>): DataSourceOptions {
  return {
    type: 'postgres',
    url: config.url,
    // TLS 证书必须校验：旧实现 rejectUnauthorized:false 等于放弃中间人防护
    ssl: config.ssl ? { rejectUnauthorized: true } : false,
    entities,
    // 开发期 schema 由实体推导；生产（Workers/Supabase）走 migrations（scripts/db-migrate.mjs）
    synchronize: config.synchronize,
    logging: false,
    // 每请求独立数据源，池内 max 支撑请求内并发查询（如 dashboard 的 Promise.all）
    poolSize: 5,
    extra: {
      max: 5,
      connectionTimeoutMillis: 15_000,
    },
  } satisfies DataSourceOptions;
}

const globalStore = globalThis as unknown as {
  __crmDbOptions?: Promise<DataSourceOptions>;
  __crmNodeDataSource?: Promise<DataSource>;
};

function getOptions(): Promise<DataSourceOptions> {
  if (!globalStore.__crmDbOptions) {
    globalStore.__crmDbOptions = resolveDbConfig().then(buildOptions);
  }
  return globalStore.__crmDbOptions;
}

export async function createRequestDataSource(): Promise<DataSource> {
  const options = await getOptions();
  const ds = new DataSource(options);
  await ds.initialize();
  return ds;
}

/** Node 单例：首次请求时懒初始化一次，之后复用连接池；初始化失败不缓存失败结果，下次请求重试。 */
async function getNodeDataSource(): Promise<DataSource> {
  if (!globalStore.__crmNodeDataSource) {
    globalStore.__crmNodeDataSource = (async () => {
      const options = await getOptions();
      const ds = new DataSource(options);
      await ds.initialize();
      if (isLocalDevelopment()) {
        // 本地 Node 首次初始化：确保默认工作区 + 开发用户 owner + 默认阶段存在（生产由迁移负责）
        await bootstrapDefaultWorkspace(ds);
      }
      return ds;
    })().catch((error: unknown) => {
      globalStore.__crmNodeDataSource = undefined;
      throw error;
    });
  }
  return globalStore.__crmNodeDataSource;
}

export interface DataSourceLease {
  db: DataSource;
  release: () => Promise<void>;
}

/** 统一获取执行器：Workers 每请求新建并释放，Node 复用单例。 */
export async function acquireRequestDataSource(): Promise<DataSourceLease> {
  if (IS_WORKERS_RUNTIME) {
    const db = await createRequestDataSource();
    return { db, release: () => db.destroy() };
  }
  const db = await getNodeDataSource();
  return { db, release: async () => undefined };
}

/**
 * 就绪探针：独立建一条连接执行 SELECT 1，带 1.5s 超时（避免 /ready 被 15s 的 TypeORM 连接超时拖住）。
 */
export async function checkDatabaseReady(timeoutMs = 1500): Promise<void> {
  const config = await resolveDbConfig();
  const client = new Client({
    connectionString: config.url,
    ssl: config.ssl ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: timeoutMs,
    query_timeout: timeoutMs,
    statement_timeout: timeoutMs,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
  } finally {
    await client.end().catch(() => undefined);
  }
}

if (!IS_WORKERS_RUNTIME && typeof process !== 'undefined' && typeof process.once === 'function') {
  // Node 进程退出前关闭连接池；不挂 SIGINT/SIGTERM 监听，避免干扰 Next dev 的信号处理
  process.once('beforeExit', () => {
    void globalStore.__crmNodeDataSource
      ?.then((ds) => (ds.isInitialized ? ds.destroy() : undefined))
      .catch(() => undefined);
  });
}
