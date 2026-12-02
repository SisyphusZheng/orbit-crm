#!/usr/bin/env node
/**
 * 幂等 SQL 迁移执行器（Orbit CRM）
 *
 * 用法：
 *   node scripts/db-migrate.mjs                 # 执行 src/server/db/migrations/*.sql 中尚未执行的迁移
 *   node scripts/db-migrate.mjs --dry-run       # 只列出待执行迁移
 *   node scripts/db-migrate.mjs --baseline-through=003_workspace_relationships.sql # 已核对的旧 schema：
 *                                               # 只登记迁移、不执行 SQL
 *   node scripts/db-migrate.mjs --database-url=postgres://...
 *
 * 连接串优先级：--database-url > process.env.DATABASE_URL > .env.local 的 DATABASE_URL
 * 行为：
 *   - 迁移记录落在 public.schema_migrations(name, applied_at)；
 *   - 每个文件在独立事务内执行，失败整体回滚并退出码非 0；
 *   - 迁移文件必须按文件名字典序执行（001_init.sql、002_xxx.sql ...）。
 *
 * 生成 001_init.sql 的方式（本地 PG）：
 *   pg_dump --schema-only --no-owner --no-privileges --schema=public "$DATABASE_URL" \
 *     > src/server/db/migrations/001_init.sql
 *   然后去掉 psql 专有的 \restrict/\unrestrict 行、CREATE SCHEMA public -> IF NOT EXISTS、
 *   uuid_generate_v4() -> gen_random_uuid()（PG13+ 内置），并追加默认管道阶段种子数据。
 */
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const migrationsDir = path.join(projectRoot, 'src/server/db/migrations');
const MIGRATIONS_TABLE = 'public.schema_migrations';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const baselineArg = process.argv.slice(2).find((arg) => arg.startsWith('--baseline-through='));
const baselineThrough = baselineArg?.slice('--baseline-through='.length);
if (args.has('--baseline') || (baselineArg && !baselineThrough)) {
  throw new Error('请指定 --baseline-through=<已核对的迁移文件名>，不能无终点登记。');
}

function readCliUrl() {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--database-url=')) return arg.slice('--database-url='.length);
  }
  return undefined;
}

/** 极简 .env.local 解析（项目无 dotenv 依赖；只支持 KEY=VALUE / 注释 / 引号）。 */
async function readEnvLocal() {
  const envPath = path.join(projectRoot, '.env.local');
  if (!existsSync(envPath)) return {};
  const raw = await readFile(envPath, 'utf8');
  const env = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

async function main() {
  const envLocal = await readEnvLocal();
  const connectionString =
    readCliUrl() ||
    process.env.DATABASE_URL ||
    envLocal.DATABASE_URL ||
    'postgres://localhost:5432/crm';
  const useSsl = (process.env.DATABASE_SSL ?? envLocal.DATABASE_SSL) === 'true';

  if (!existsSync(migrationsDir)) {
    throw new Error(`迁移目录不存在：${migrationsDir}`);
  }
  const files = (await readdir(migrationsDir))
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
  if (files.length === 0) {
    console.log('没有找到迁移文件，跳过。');
    return;
  }

  if (baselineArg && !files.includes(baselineThrough)) throw new Error('baseline 终点不是现有迁移文件。');
  const baselineFiles = baselineArg ? new Set(files.slice(0, files.indexOf(baselineThrough) + 1)) : null;

  const client = new pg.Client({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: true } : undefined,
    application_name: 'orbit-crm-migrate',
  });
  await client.connect();
  try {
    await client.query('SET search_path TO public');
    await client.query(`
      CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const applied = new Set(
      (await client.query(`SELECT name FROM ${MIGRATIONS_TABLE}`)).rows.map((row) => row.name),
    );
    const pending = files.filter((name) => !applied.has(name) && (!baselineFiles || baselineFiles.has(name)));

    if (pending.length === 0) {
      console.log('没有待执行迁移（数据库已是最新）。');
      return;
    }
    if (dryRun) {
      console.log(`待执行迁移 ${pending.length} 个：`);
      for (const name of pending) console.log(`  - ${name}`);
      return;
    }

    for (const name of pending) {
      const sql = await readFile(path.join(migrationsDir, name), 'utf8');
      if (baselineFiles) {
        await client.query(`INSERT INTO ${MIGRATIONS_TABLE} (name) VALUES ($1)`, [name]);
        console.log(`[baseline] 已登记 ${name}（未执行 SQL）`);
        continue;
      }
      console.log(`[migrate] 执行 ${name} ...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        // 001_init.sql 里有 SET search_path = ''，避免污染后续语句
        await client.query('SET search_path TO public');
        await client.query(`INSERT INTO ${MIGRATIONS_TABLE} (name) VALUES ($1)`, [name]);
        await client.query('COMMIT');
        console.log(`[migrate] ${name} 完成`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`迁移 ${name} 失败：${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
