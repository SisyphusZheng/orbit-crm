/**
 * 数据库连接配置解析（环境自适应）：
 * - Cloudflare Workers（OpenNext）：优先使用 Hyperdrive binding（边缘连接池 → Supabase PG）；
 * - 本地 Node dev：回退 DATABASE_URL（本地 PG），开发期允许 synchronize。
 */
export interface DbConfig {
  url: string;
  ssl: boolean;
  synchronize: boolean;
}

interface HyperdriveBinding {
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
}

async function resolveHyperdrive(): Promise<HyperdriveBinding | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const env = getCloudflareContext().env as unknown as { HYPERDRIVE?: HyperdriveBinding };
    return env?.HYPERDRIVE ?? null;
  } catch {
    // 非 OpenNext 运行时（本地 Node dev / next build）——走环境变量
    return null;
  }
}

export async function resolveDbConfig(): Promise<DbConfig> {
  const synchronize = process.env.NODE_ENV !== 'production';

  const hyperdrive = await resolveHyperdrive();
  if (hyperdrive?.connectionString) {
    // sslmode 由连接串自带（pg 驱动会解析 sslmode=require）
    return { url: hyperdrive.connectionString, ssl: false, synchronize };
  }
  if (hyperdrive?.host && hyperdrive.user) {
    const { host, port = 5432, user, password = '', database = 'postgres' } = hyperdrive;
    return {
      url: `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`,
      ssl: false,
      synchronize,
    };
  }

  return {
    url: process.env.DATABASE_URL ?? 'postgres://localhost:5432/crm',
    ssl: process.env.DATABASE_SSL === 'true',
    synchronize,
  };
}
