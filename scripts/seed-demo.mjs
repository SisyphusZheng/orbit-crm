#!/usr/bin/env node
/**
 * Orbit CRM 演示数据种子（v3：workspace-aware / 幂等 / 干净 / 时间有纵深）
 *
 * 设计目标
 * - workspace-aware：幂等创建/复用 slug='default' 的默认工作区（全量演示数据）与
 *   slug='empty-demo' 的空工作区（隔离验收用）；9 张业务表所有演示行写入 "workspaceId"。
 * - 幂等：所有演示行使用固定 UUID 命名空间（见 DEMO_ID_PREFIX），每次执行先删本脚本命名空间内的旧行、
 *   再按同一份时间表重建；workspaces/memberships/profiles 用固定 UUID upsert，重复执行结果一致。
 * - 干净：不含冒烟/测试/自动化验收类数据；公司集合固定为 8 家（Acme Corp 只有一条）。
 * - 有纵深：createdAt 分散在近 6 个月，商机阶段流转生成匹配的 stage_changed activities，
 *   Won/Lost 商机带 closedAt / lostReason，供仪表盘趋势、赢单率、输单原因分布使用。
 * - 复盘契约：Opportunity.closedAt / lostReason / stageEnteredAt 由后端 task-2 落地；
 *   本脚本运行时会探测这三列是否存在，存在则写入，不存在则跳过并提示。
 * - 验收账号：dev 用户（全 0 UUID）是默认工作区 owner；另建 profile 租户 B（DEMO_USER_B_ID），
 *   在默认工作区是 member（用于验证「member 删除 403」），在 empty-demo 是 owner（用于验证隔离）。
 *
 * 执行方式（直连 PostgreSQL，无新增依赖，pg 已在 package.json 中）
 *   前置：先跑 `pnpm db:migrate`（002_workspaces.sql 会建 workspaces/memberships 并给 9 表加 workspaceId）。
 *   node scripts/seed-demo.mjs             # 写入/重建演示数据（幂等）
 *   node scripts/seed-demo.mjs --dry-run   # 只读：连接数据库、打印将写入的数据计划，不写任何行
 *   node scripts/seed-demo.mjs --help
 *   日常干净演示用 `pnpm db:reset`（= node scripts/reset-demo.mjs --yes，先清空业务表再调用本脚本）。
 *
 * 环境变量：DATABASE_URL（默认 postgres://localhost:5432/crm）、DATABASE_SSL（true/false）。
 * 会尝试读取仓库根目录 .env.local，已存在的 process.env 优先。
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const { Client } = pg;

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/** 业务表（reset 时清空）；顺序为「子 → 父」，供 TRUNCATE / DELETE 使用 */
export const BUSINESS_TABLES = [
  'activities',
  'emails',
  'favorites',
  'notes',
  'tasks',
  'opportunities',
  'people',
  'companies',
];

/** reset 默认保留的表：身份/工作区/管道配置表，不清空，由 seed 幂等 upsert/补种 */
export const KEEP_TABLES = ['profiles', 'workspaces', 'memberships', 'pipeline_stages'];

/** 演示数据固定 UUID 命名空间（8 位十六进制前缀；完整格式 8-4-4-4-12） */
const DEMO_ID_PREFIX = {
  companies: 'c0000000',
  people: 'ab000000',
  opportunities: '0b000000',
  notes: 'd0000000',
  tasks: '7a000000',
  activities: 'ac000000',
  favorites: 'fa000000',
  emails: 'e0000000',
  pipelineStages: '51a9e000',
};

/**
 * workspace 常量：默认工作区 id/slug 必须与 src/server/domain/workspace-constants.ts 与
 * src/server/db/migrations/002_workspaces.sql 保持一致（迁移负责创建 default；seed 兜底 upsert）。
 */
export const WORKSPACE_DEFAULT_ID = '00000000-0000-4000-8000-0000000000aa';
export const WORKSPACE_DEFAULT_SLUG = 'default';
export const WORKSPACE_DEFAULT_NAME = '默认工作区';
export const WORKSPACE_EMPTY_ID = '00000000-0000-4000-8000-0000000000b1';
export const WORKSPACE_EMPTY_SLUG = 'empty-demo';
export const WORKSPACE_EMPTY_NAME = '空演示工作区';

/** 开发直通用户（默认工作区 owner）与演示用第二用户（默认工作区 member / empty-demo owner） */
export const DEV_USER_ID = '00000000-0000-0000-0000-000000000000';
export const DEV_USER_EMAIL = 'dev@local.crm';
export const DEV_USER_NAME = 'Dev User';
export const DEMO_USER_B_ID = '00000000-0000-4000-8000-0000000000c1';
export const DEMO_USER_B_EMAIL = 'tenant-b@orbit.local';
export const DEMO_USER_B_NAME = '租户 B 演示账号';

/** memberships 固定 id（dev owner 用 002 迁移里的固定 id，避免重复行；其它两条为 seed 新增） */
const MEMBERSHIP_DEV_DEFAULT_ID = '00000000-0000-4000-8000-0000000000bb';
const MEMBERSHIP_B_DEFAULT_ID = '00000000-0000-4000-8000-0000000000d1';
const MEMBERSHIP_B_EMPTY_ID = '00000000-0000-4000-8000-0000000000d2';

/** 9 张带 workspaceId 的业务表（pipeline_stages 由本脚本按工作区补种） */
export const WORKSPACE_SCOPED_TABLES = [
  'companies',
  'people',
  'opportunities',
  'notes',
  'tasks',
  'activities',
  'favorites',
  'emails',
  'pipeline_stages',
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** 默认销售管道（与 src/server/db/seed.ts:5-15 保持一致；仅在 pipeline_stages 为空/缺名称时兜底） */
const DEFAULT_STAGES = [
  { name: 'Lead', position: 1, isWon: false, isLost: false, color: '#a3a3a3' },
  { name: 'Qualified', position: 2, isWon: false, isLost: false, color: '#f59e0b' },
  { name: 'Meeting', position: 3, isWon: false, isLost: false, color: '#3b82f6' },
  { name: 'Proposal', position: 4, isWon: false, isLost: false, color: '#8b5cf6' },
  { name: 'Negotiation', position: 5, isWon: false, isLost: false, color: '#ec4899' },
  { name: 'Won', position: 6, isWon: true, isLost: false, color: '#10b981' },
  { name: 'Lost', position: 7, isWon: false, isLost: true, color: '#ef4444' },
];

// ---------------------------------------------------------------------------
// 环境与数据库连接
// ---------------------------------------------------------------------------

/** 极简 .env 解析：不覆盖已存在的 process.env（避免把 CI/lead 注入的值冲掉） */
export function loadEnvFile(file = path.resolve(process.cwd(), '.env.local')) {
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    if (process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
  return true;
}

function maskedDbTarget(connectionString) {
  try {
    const url = new URL(connectionString);
    return `${url.hostname}${url.port ? `:${url.port}` : ''}/${url.pathname.replace(/^\//, '')}`;
  } catch {
    return '(无法解析的连接串)';
  }
}

/** 打开数据库连接；调用方负责 end() */
export async function openDatabase() {
  loadEnvFile();
  const connectionString = (process.env.DATABASE_URL ?? '').trim() || 'postgres://localhost:5432/crm';
  const useSsl = (process.env.DATABASE_SSL ?? '').toLowerCase() === 'true';
  const client = new Client({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();
  return { client, target: maskedDbTarget(connectionString) };
}

function qIdent(name) {
  // 仅用于本文件内的常量表名/列名；不接受外部输入
  return `"${name}"`;
}

async function appendDemoNamespaceFilter(client, table) {
  const prefix = DEMO_ID_PREFIX[table];
  if (!prefix) throw new Error(`未定义演示 ID 前缀：${table}`);
  const result = await client.query(`DELETE FROM ${qIdent(table)} WHERE id::text LIKE $1`, [`${prefix}-%`]);
  return result.rowCount ?? 0;
}

async function insertRows(client, table, rows) {
  if (!rows.length) return 0;
  for (const row of rows) {
    const columns = Object.keys(row);
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
    await client.query(
      `INSERT INTO ${qIdent(table)} (${columns.map(qIdent).join(', ')}) VALUES (${placeholders})`,
      columns.map((column) => row[column]),
    );
  }
  return rows.length;
}

/** 断言 workspace schema 已就绪（表 + 9 表 workspaceId 列）；未迁移时给可执行提示，而不是 SQL 报错 */
export async function assertTablesExist(client) {
  const required = [
    'profiles',
    'workspaces',
    'memberships',
    ...WORKSPACE_SCOPED_TABLES,
  ];
  const result = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [required],
  );
  const existing = new Set(result.rows.map((row) => row.table_name));
  const missing = required.filter((name) => !existing.has(name));
  if (missing.length) {
    throw new Error(
      `数据库缺少表：${missing.join(', ')}。请先执行迁移（pnpm db:migrate；002_workspaces.sql 会创建 workspaces/memberships）后再跑本脚本。`,
    );
  }
  const columnRows = await client.query(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'workspaceId' AND table_name = ANY($1::text[])`,
    [WORKSPACE_SCOPED_TABLES],
  );
  const withColumn = new Set(columnRows.rows.map((row) => row.table_name));
  const missingColumn = WORKSPACE_SCOPED_TABLES.filter((name) => !withColumn.has(name));
  if (missingColumn.length) {
    throw new Error(
      `以下表缺少 "workspaceId" 列：${missingColumn.join(', ')}。请先执行迁移：pnpm db:migrate（002_workspaces.sql）。`,
    );
  }
}

// ---------------------------------------------------------------------------
// 管道阶段
// ---------------------------------------------------------------------------

function demoStageId(position) {
  return `${DEMO_ID_PREFIX.pipelineStages}-0000-4000-8000-${String(position).padStart(12, '0')}`;
}

/** 默认 7 阶段的完整行（固定 id + workspaceId，供空库/缺阶段时兜底插入） */
function defaultStageRows(workspaceId) {
  return DEFAULT_STAGES.map((stage) => ({
    id: demoStageId(stage.position),
    workspaceId,
    name: stage.name,
    position: stage.position,
    isWon: stage.isWon,
    isLost: stage.isLost,
    color: stage.color,
  }));
}

async function readStages(client, workspaceId) {
  const result = await client.query(
    `SELECT id, name, position, "isWon", "isLost", color FROM pipeline_stages
      WHERE "workspaceId" = $1 ORDER BY position ASC`,
    [workspaceId],
  );
  return result.rows;
}

/** 读取指定工作区现有阶段；为空或缺少默认阶段名时补插（幂等：只补缺，不动已有阶段） */
async function ensureStages(client, workspaceId) {
  let stages = await readStages(client, workspaceId);
  if (!stages.length) {
    await insertRows(client, 'pipeline_stages', defaultStageRows(workspaceId));
    return readStages(client, workspaceId);
  }
  const existingNames = new Set(stages.map((stage) => stage.name));
  const missing = DEFAULT_STAGES.filter((stage) => !existingNames.has(stage.name)).map((stage) => ({
    id: demoStageId(stage.position),
    workspaceId,
    name: stage.name,
    position: stage.position,
    isWon: stage.isWon,
    isLost: stage.isLost,
    color: stage.color,
  }));
  if (missing.length) {
    await insertRows(client, 'pipeline_stages', missing);
    stages = await readStages(client, workspaceId);
  }
  return stages;
}

// ---------------------------------------------------------------------------
// 工作区 / 成员 / 身份（workspace-aware）
// ---------------------------------------------------------------------------

async function readWorkspaceBySlug(client, slug) {
  const result = await client.query(`SELECT id, name, slug FROM workspaces WHERE slug = $1`, [slug]);
  return result.rows[0] ?? null;
}

/**
 * 幂等确保两个演示工作区存在：
 * - default：迁移 002 已创建（固定 id 000...aa）；若缺失则按固定 id 兜底创建；
 * - empty-demo：固定 id 000...b1，用于隔离验收（无任何业务数据）。
 * 返回 { defaultId, emptyId }（以数据库实际行为准，避免 slug 冲突时 id 漂移）。
 */
async function ensureWorkspaces(client) {
  const ensure = async (slug, fixedId, name) => {
    let row = await readWorkspaceBySlug(client, slug);
    if (!row) {
      await client.query(
        `INSERT INTO workspaces (id, name, slug, "createdAt") VALUES ($1, $2, $3, now())
         ON CONFLICT DO NOTHING`,
        [fixedId, name, slug],
      );
      row = await readWorkspaceBySlug(client, slug);
    }
    if (!row) throw new Error(`无法创建或读取工作区（slug=${slug}），请检查 workspaces 表/迁移。`);
    if (row.name !== name) {
      await client.query(`UPDATE workspaces SET name = $2 WHERE id = $1`, [row.id, name]);
    }
    return row.id;
  };
  const defaultId = await ensure(WORKSPACE_DEFAULT_SLUG, WORKSPACE_DEFAULT_ID, WORKSPACE_DEFAULT_NAME);
  const emptyId = await ensure(WORKSPACE_EMPTY_SLUG, WORKSPACE_EMPTY_ID, WORKSPACE_EMPTY_NAME);
  return { defaultId, emptyId };
}

/** 只读解析工作区 id（dry-run 用；不存在则返回常量 id 并标记 exists=false，不写库） */
async function readWorkspaceIds(client) {
  const defaultRow = await readWorkspaceBySlug(client, WORKSPACE_DEFAULT_SLUG);
  const emptyRow = await readWorkspaceBySlug(client, WORKSPACE_EMPTY_SLUG);
  return {
    defaultId: defaultRow?.id ?? WORKSPACE_DEFAULT_ID,
    emptyId: emptyRow?.id ?? WORKSPACE_EMPTY_ID,
    exists: { default: Boolean(defaultRow), empty: Boolean(emptyRow) },
  };
}

/** 幂等确保演示 profile：dev 用户（默认工作区 owner）+ 租户 B（隔离验收用） */
async function ensureProfiles(client) {
  const ensure = async (id, email, name, { refresh = false } = {}) => {
    const existing = await client.query(`SELECT id FROM profiles WHERE id = $1`, [id]);
    if (existing.rows.length) {
      // 租户 B 的 profile 邮箱可能被调试头（X-Debug-Profile-Id）临时改写，seed 时拉回固定值
      if (refresh) {
        await client.query(`UPDATE profiles SET email = $2, name = $3 WHERE id = $1`, [id, email, name]);
      }
      return;
    }
    await client.query(
      `INSERT INTO profiles (id, email, name, "createdAt") VALUES ($1, $2, $3, now())
       ON CONFLICT DO NOTHING`,
      [id, email, name],
    );
  };
  await ensure(DEV_USER_ID, DEV_USER_EMAIL, DEV_USER_NAME);
  await ensure(DEMO_USER_B_ID, DEMO_USER_B_EMAIL, DEMO_USER_B_NAME, { refresh: true });
}

/** 幂等确保 membership：dev=owner@default；租户B=member@default + owner@empty-demo（角色闸门验收） */
async function ensureMemberships(client, { defaultId, emptyId }) {
  const upsert = async (id, workspaceId, userId, role) => {
    await client.query(
      `INSERT INTO memberships (id, "workspaceId", "userId", role, "createdAt")
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT ("userId", "workspaceId") DO UPDATE SET role = EXCLUDED.role`,
      [id, workspaceId, userId, role],
    );
  };
  await upsert(MEMBERSHIP_DEV_DEFAULT_ID, defaultId, DEV_USER_ID, 'owner');
  await upsert(MEMBERSHIP_B_DEFAULT_ID, defaultId, DEMO_USER_B_ID, 'member');
  await upsert(MEMBERSHIP_B_EMPTY_ID, emptyId, DEMO_USER_B_ID, 'owner');
}

/**
 * empty-demo 是「隔离验收专用」工作区：保证它没有任何业务数据（含管道阶段）。
 * 目的：verify-tenancy 可以断言 B 的 9 组端点全空；也避免误操作后脏数据让验收不稳定。
 */
async function ensureEmptyWorkspaceClean(client, emptyId) {
  for (const table of WORKSPACE_SCOPED_TABLES) {
    await client.query(`DELETE FROM ${qIdent(table)} WHERE "workspaceId" = $1`, [emptyId]);
  }
}

// ---------------------------------------------------------------------------
// 复盘契约字段探测（后端 task-2：closedAt / lostReason / stageEnteredAt）
// ---------------------------------------------------------------------------

async function readOpportunityColumnTypes(client) {
  const result = await client.query(
    `SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'opportunities'`,
  );
  return new Map(result.rows.map((row) => [row.column_name, row.data_type]));
}

function timestampValue(value, dataType) {
  if (!value) return null;
  if (dataType === 'date') return dateOnly(value);
  return value instanceof Date ? value : new Date(value);
}

// ---------------------------------------------------------------------------
// 时间工具（相对当前时间，演示数据永不过期）
// ---------------------------------------------------------------------------

const NOW = new Date();

function startOfToday() {
  const date = new Date(NOW);
  date.setHours(0, 0, 0, 0);
  return date;
}

/** n 天前（保留可选钟点） */
function daysAgo(n, hour = 10) {
  const date = startOfToday();
  date.setDate(date.getDate() - n);
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** n 天后 */
function daysFromNow(n, hour = 18) {
  const date = startOfToday();
  date.setDate(date.getDate() + n);
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** n 个月前（日期钳制到 28 号以避免月末溢出） */
function monthsAgo(n, day = 15, hour = 10) {
  const base = startOfToday();
  const date = new Date(base.getFullYear(), base.getMonth() - n, Math.min(day, 28), hour, 0, 0, 0);
  return date;
}

const dateOnly = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function moveDate(start, end, index, total) {
  if (total <= 0) return new Date(end);
  return new Date(start.getTime() + Math.round(((end.getTime() - start.getTime()) * index) / total));
}

// ---------------------------------------------------------------------------
// 演示数据设计（8 公司 / 12 联系人 / 13 商机 / 备注 / 任务 / 收藏 / 邮件）
// ---------------------------------------------------------------------------

const COMPANIES = [
  { name: 'Acme Corp', domain: 'acme.com', industry: '制造业', phone: '010-8588-1200', website: 'https://acme.com', address: '北京市朝阳区建国路 88 号', employees: 120, created: { months: 5, day: 6 } },
  { name: 'Globex', domain: 'globex.io', industry: '互联网', phone: '021-6888-3400', website: 'https://globex.io', address: '上海市浦东新区世纪大道 100 号', employees: 340, created: { months: 5, day: 18 } },
  { name: 'Initech', domain: 'initech.com', industry: '软件', phone: '010-6266-0086', website: 'https://initech.com', address: '北京市海淀区中关村大街 1 号', employees: 86, created: { months: 4, day: 9 } },
  { name: 'Umbrella 医疗', domain: 'umbrella.health', industry: '医疗健康', phone: '020-3888-2100', website: 'https://umbrella.health', address: '广州市天河区珠江新城 8 号', employees: 2100, created: { months: 4, day: 21 } },
  { name: 'Stark 工业集团', domain: 'stark.com.cn', industry: '新能源', phone: '0755-8666-5600', website: 'https://stark.com.cn', address: '深圳市南山区科技园 3 号', employees: 5600, created: { months: 3, day: 12 } },
  { name: 'Hooli', domain: 'hooli.xyz', industry: '云计算', phone: '0571-8899-0950', website: 'https://hooli.xyz', address: '杭州市西湖区文三路 90 号', employees: 950, created: { months: 3, day: 26 } },
  { name: 'Pied Piper', domain: 'piedpiper.net', industry: '数据压缩', phone: '028-8555-0024', website: 'https://piedpiper.net', address: '成都市高新区天府大道 666 号', employees: 24, created: { months: 2, day: 8 } },
  { name: 'Wayne 企业', domain: 'wayne.ent', industry: '综合投资', phone: '010-6505-3200', website: 'https://wayne.ent', address: '北京市朝阳区国贸三期 18 层', employees: 3200, created: { months: 1, day: 15 } },
];

const PEOPLE = [
  { firstName: '志强', lastName: '王', jobTitle: '采购总监', email: 'wangzhiqiang@acme.com', phone: '138-0000-1111', companyIdx: 0, created: { months: 5, day: 8 } },
  { firstName: '雅婷', lastName: '李', jobTitle: 'CFO', email: 'liyating@acme.com', phone: '138-0000-2222', companyIdx: 0, created: { months: 5, day: 9 } },
  { firstName: '建国', lastName: '张', jobTitle: '技术 VP', email: 'zhangjianguo@globex.io', phone: '139-0000-3333', companyIdx: 1, created: { months: 5, day: 20 } },
  { firstName: '美玲', lastName: '陈', jobTitle: '运维经理', email: 'chenmeiling@globex.io', phone: null, companyIdx: 1, created: { months: 5, day: 21 } },
  { firstName: 'Peter', lastName: 'Gibbons', jobTitle: '工程师', email: 'peter@initech.com', phone: null, companyIdx: 2, created: { months: 4, day: 11 } },
  { firstName: '思远', lastName: '刘', jobTitle: '副院长', email: 'liusiyuan@umbrella.health', phone: '137-0000-4444', companyIdx: 3, created: { months: 4, day: 23 } },
  { firstName: 'Tony', lastName: 'Stark', jobTitle: 'CEO', email: 'tony@stark.com.cn', phone: '136-0000-5555', companyIdx: 4, created: { months: 3, day: 14 } },
  { firstName: '小峰', lastName: '赵', jobTitle: '采购经理', email: 'xiaofeng@stark.com.cn', phone: null, companyIdx: 4, created: { months: 3, day: 15 } },
  { firstName: 'Gavin', lastName: 'Belson', jobTitle: 'CEO', email: 'gavin@hooli.xyz', phone: null, companyIdx: 5, created: { months: 3, day: 28 } },
  { firstName: 'Richard', lastName: 'Hendricks', jobTitle: '创始人', email: 'richard@piedpiper.net', phone: null, companyIdx: 6, created: { months: 2, day: 10 } },
  { firstName: 'Bruce', lastName: 'Wayne', jobTitle: '董事长', email: 'bruce@wayne.ent', phone: '135-0000-6666', companyIdx: 7, created: { months: 1, day: 17 } },
  { firstName: 'Lucius', lastName: 'Fox', jobTitle: '研发总监', email: 'lucius@wayne.ent', phone: null, companyIdx: 7, created: { months: 1, day: 18 } },
];

/**
 * 13 个商机：阶段轨迹决定 activities 时间线；Won/Lost 带 closedAt（+ Lost 的 lostReason）。
 * created 分布在近 6 个月（每月至少 1 个），保证「近 6 个月新增商机」趋势图有 6 根柱。
 * 分布：2 Won / 2 Lost / 9 进行中，用于演示赢单率 50% 与输单原因分布（2 个原因）。
 */
const DEALS = [
  { name: 'Acme 年度采购合同', amount: 480000, companyIdx: 0, contactIdx: 0, visited: ['Lead', 'Qualified', 'Meeting', 'Proposal'], created: { months: 5, day: 12 }, enteredDaysAgo: 6, closeInDays: 45 },
  { name: 'Acme 二期扩容', amount: 120000, companyIdx: 0, contactIdx: 1, visited: ['Lead'], created: { months: 1, day: 20 }, enteredDaysAgo: null, closeInDays: 30 },
  { name: 'Globex 云迁移项目', amount: 860000, companyIdx: 1, contactIdx: 2, visited: ['Lead', 'Qualified'], created: { months: 4, day: 6 }, enteredDaysAgo: 21, closeInDays: 60 },
  { name: 'Globex 监控组件采购', amount: 95000, companyIdx: 1, contactIdx: 3, visited: ['Lead', 'Qualified', 'Meeting', 'Lost'], created: { months: 3, day: 4 }, closedDaysAgo: 20, lostReason: 'competitor' },
  { name: 'Initech 内部工具升级', amount: 168000, companyIdx: 2, contactIdx: 4, visited: ['Lead', 'Qualified', 'Proposal', 'Negotiation'], created: { months: 4, day: 15 }, enteredDaysAgo: 4, closeInDays: 20 },
  { name: 'Umbrella 数据平台', amount: 1250000, companyIdx: 3, contactIdx: 5, visited: ['Lead', 'Qualified'], created: { months: 5, day: 3 }, enteredDaysAgo: 34, closeInDays: 75 },
  { name: 'Stark 集团新能源合作', amount: 3200000, companyIdx: 4, contactIdx: 6, visited: ['Lead', 'Meeting', 'Proposal', 'Negotiation', 'Won'], created: { months: 4, day: 25 }, closedDaysAgo: 9 },
  { name: 'Stark 实验室设备', amount: 430000, companyIdx: 4, contactIdx: 7, visited: ['Lead'], created: { months: 2, day: 18 }, enteredDaysAgo: null, closeInDays: 50 },
  { name: 'Hooli 基础设施框架', amount: 2100000, companyIdx: 5, contactIdx: 8, visited: ['Lead', 'Qualified', 'Meeting', 'Proposal', 'Negotiation', 'Won'], created: { months: 5, day: 9 }, closedDaysAgo: 34 },
  { name: 'Pied Piper 中间件', amount: 76000, companyIdx: 6, contactIdx: 9, visited: ['Qualified', 'Meeting'], created: { months: 0, day: 2 }, enteredDaysAgo: 3, closeInDays: 40 },
  { name: 'Wayne 年度框架协议', amount: 1800000, companyIdx: 7, contactIdx: 10, visited: ['Lead', 'Qualified', 'Meeting', 'Negotiation'], created: { months: 3, day: 20 }, enteredDaysAgo: 12, closeInDays: 25 },
  { name: 'Wayne 研发中台', amount: 920000, companyIdx: 7, contactIdx: 11, visited: ['Lead', 'Qualified'], created: { months: 2, day: 25 }, enteredDaysAgo: 18, closeInDays: 70 },
  { name: 'Globex 海外节点扩容', amount: 500000, companyIdx: 1, contactIdx: 2, visited: ['Lead', 'Qualified', 'Meeting', 'Negotiation', 'Lost'], created: { months: 5, day: 22 }, closedDaysAgo: 62, lostReason: 'no_budget' },
];

/** 输单原因枚举（与 src/server/domain/lost-reasons.ts 保持一致：price|competitor|no_budget|no_decision|other） */
const LOST_REASONS = ['price', 'competitor', 'no_budget', 'no_decision', 'other'];
const LOST_REASON_LABELS = {
  price: '价格高于预算',
  competitor: '竞品方案更优',
  no_budget: '预算冻结/削减',
  no_decision: '客户内部未决策',
  other: '其他',
};

const NOTES = [
  { companyIdx: 0, body: '初次拜访印象良好：采购流程约一个季度，关键决策人是王总监，CFO 李雅婷参与预算审批。', daysAgo: 45 },
  { companyIdx: 0, body: '对方要求提供等保三级资质证明，已提交给售前团队，预计本周反馈。', daysAgo: 18 },
  { companyIdx: 1, body: '技术 VP 张建国关注迁移窗口与数据一致性，建议下次评审带上架构师。', daysAgo: 32 },
  { companyIdx: 3, body: '副院长刘思远提出数据平台需通过院内合规评审，周期约 6 周，需提前准备材料。', daysAgo: 27 },
  { dealIdx: 10, body: '客户确认预算 180 万，价格条款仍在谈；主要竞品为两家头部厂商，需突出交付周期优势。', daysAgo: 12 },
  { personIdx: 0, body: '王总监偏好邮件沟通，重要节点需同步 CFO 一起确认。', daysAgo: 12 },
];

const TASKS = [
  { title: '发送 Acme 报价单 V2', companyIdx: 0, dueAt: daysAgo(1), createdAt: daysAgo(6) },
  { title: '整理行业案例集', standalone: true, dueAt: daysFromNow(2), createdAt: daysAgo(10) },
  { title: '回访 Globex 张建国（确认迁移窗口）', personIdx: 2, dueAt: daysFromNow(0), createdAt: daysAgo(4) },
  { title: '准备 Stark 新能源方案评审材料', companyIdx: 4, dueAt: daysFromNow(5), createdAt: daysAgo(3) },
  { title: '更新 Q4 管道预测', standalone: true, dueAt: daysFromNow(10), createdAt: daysAgo(2) },
  {
    title: '提交 Umbrella 数据平台技术方案',
    dealIdx: 5,
    dueAt: daysAgo(10),
    createdAt: daysAgo(14),
    status: 'done',
    completedAt: daysAgo(9),
  },
];

const FAVORITES = [
  { companyIdx: 0, createdAt: daysAgo(2) },
  { personIdx: 0, createdAt: daysAgo(7) },
  { dealIdx: 6, createdAt: daysAgo(12) },
];

/** 邮件线程：Acme 王志强的「报价单」往返 + 公司层一封方案说明（本地无 RESEND key 时这些是历史模拟发送记录） */
const EMAILS = [
  {
    direction: 'out',
    personIdx: 0,
    subject: 'Acme 年度采购合同报价单 V2',
    body: '王总您好，附件是更新后的报价单 V2，含三年服务与实施排期，请查收。如有条款需要调整，随时沟通。',
    status: 'delivered',
    createdAt: daysAgo(6, 11),
    providerMessageId: 'demo-out-acme-quote-v2',
  },
  {
    direction: 'in',
    personIdx: 0,
    subject: 'Re: Acme 年度采购合同报价单 V2',
    body: '报价已收到，整体在预算范围内。CFO 需要再看一下付款节点，本周内给答复。',
    status: 'received',
    createdAt: daysAgo(5, 15),
    providerMessageId: '<demo-in-acme-quote-v2@acme.com>',
  },
  {
    direction: 'out',
    personIdx: 0,
    subject: 'Re: Acme 年度采购合同报价单 V2',
    body: '好的，付款节点可调整为 3:4:3，我把调整版今天发您。',
    status: 'sent',
    createdAt: daysAgo(4, 10),
    providerMessageId: 'demo-out-acme-quote-v2-reply',
  },
  {
    direction: 'out',
    companyIdx: 0,
    subject: 'Acme 二期扩容方案说明',
    body: '附上二期扩容的容量评估与实施计划，供内部评审参考。',
    status: 'delivered',
    createdAt: daysAgo(21, 14),
    providerMessageId: 'demo-out-acme-phase2',
  },
];

// ---------------------------------------------------------------------------
// 数据计划构建
// ---------------------------------------------------------------------------

function demoId(prefix, index) {
  return `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function buildPlan({ stages, columnTypes, workspaceIds }) {
  const defaultWorkspaceId = workspaceIds.defaultId;
  const stageByName = new Map(stages.map((stage) => [stage.name, stage]));
  for (const deal of DEALS) {
    for (const name of deal.visited) {
      if (!stageByName.has(name)) {
        throw new Error(
          `管道阶段缺少「${name}」。当前阶段：${stages.map((stage) => stage.name).join(', ')}。` +
            '请先让应用完成 pipeline_stages 初始化（pnpm dev 首请求），或清空 pipeline_stages 后由本脚本补默认 7 阶段。',
        );
      }
    }
    if (deal.lostReason && !LOST_REASONS.includes(deal.lostReason)) {
      throw new Error(`未知的输单原因「${deal.lostReason}」，可选值：${LOST_REASONS.join(' / ')}`);
    }
  }

  const companyIds = COMPANIES.map((_, index) => demoId(DEMO_ID_PREFIX.companies, index + 1));
  const personIds = PEOPLE.map((_, index) => demoId(DEMO_ID_PREFIX.people, index + 1));
  const dealIds = DEALS.map((_, index) => demoId(DEMO_ID_PREFIX.opportunities, index + 1));

  const companies = COMPANIES.map((company, index) => {
    const createdAt = monthsAgo(company.created.months, company.created.day, 10);
    return {
      id: companyIds[index],
      workspaceId: defaultWorkspaceId,
      name: company.name,
      domain: company.domain,
      industry: company.industry,
      phone: company.phone,
      website: company.website,
      address: company.address,
      employees: company.employees,
      createdAt,
      updatedAt: createdAt,
    };
  });

  const people = PEOPLE.map((person, index) => {
    const createdAt = monthsAgo(person.created.months, person.created.day, 11);
    return {
      id: personIds[index],
      workspaceId: defaultWorkspaceId,
      firstName: person.firstName,
      lastName: person.lastName,
      email: person.email,
      phone: person.phone,
      jobTitle: person.jobTitle,
      companyId: companyIds[person.companyIdx],
      createdAt,
      updatedAt: createdAt,
    };
  });

  const activities = [];
  let activitySeq = 0;
  const pushActivity = (activity) => {
    activitySeq += 1;
    activities.push({
      id: demoId(DEMO_ID_PREFIX.activities, activitySeq),
      workspaceId: defaultWorkspaceId,
      ...activity,
    });
  };

  for (const [index, company] of companies.entries()) {
    pushActivity({
      targetType: 'company',
      targetId: company.id,
      type: 'created',
      title: `创建公司「${COMPANIES[index].name}」`,
      meta: null,
      actorId: DEV_USER_ID,
      createdAt: company.createdAt,
    });
  }

  for (const [index, person] of people.entries()) {
    pushActivity({
      targetType: 'person',
      targetId: person.id,
      type: 'created',
      title: `新建联系人「${[PEOPLE[index].firstName, PEOPLE[index].lastName].filter(Boolean).join(' ')}」`,
      meta: null,
      actorId: DEV_USER_ID,
      createdAt: person.createdAt,
    });
  }

  const hasClosedAt = columnTypes.has('closedAt');
  const hasLostReason = columnTypes.has('lostReason');
  const hasStageEnteredAt = columnTypes.has('stageEnteredAt');
  const closedAtType = columnTypes.get('closedAt');
  const stageEnteredAtType = columnTypes.get('stageEnteredAt');

  const opportunities = DEALS.map((deal, index) => {
    const createdAt = monthsAgo(deal.created.months, deal.created.day, 9);
    const closed = deal.closedDaysAgo != null ? daysAgo(deal.closedDaysAgo, 16) : null;
    let end;
    if (closed) {
      end = closed;
    } else if (deal.enteredDaysAgo != null) {
      end = daysAgo(deal.enteredDaysAgo, 15);
    } else {
      end = createdAt;
    }
    if (end.getTime() <= createdAt.getTime()) end = new Date(createdAt.getTime() + DAY_MS);
    if (end.getTime() >= NOW.getTime()) end = daysAgo(1, 15);

    const visited = deal.visited;
    const moves = visited.slice(1);
    const stageEnteredAt = end;
    const closedAt = closed ? end : null;

    const row = {
      id: dealIds[index],
      workspaceId: defaultWorkspaceId,
      name: deal.name,
      amount: deal.amount,
      stageId: stageByName.get(visited[visited.length - 1]).id,
      companyId: companyIds[deal.companyIdx],
      contactId: personIds[deal.contactIdx],
      expectedCloseDate: dateOnly(closed ?? daysFromNow(deal.closeInDays ?? 45)),
      createdAt,
      updatedAt: closed ?? stageEnteredAt,
      closedAt: hasClosedAt ? timestampValue(closedAt, closedAtType) : undefined,
      lostReason: hasLostReason ? deal.lostReason ?? null : undefined,
      stageEnteredAt: hasStageEnteredAt ? timestampValue(stageEnteredAt, stageEnteredAtType) : undefined,
    };
    // 不写入不存在的新列（基线库在 task-2 迁移前跑 seed 时不报错）
    if (!hasClosedAt) delete row.closedAt;
    if (!hasLostReason) delete row.lostReason;
    if (!hasStageEnteredAt) delete row.stageEnteredAt;

    pushActivity({
      targetType: 'opportunity',
      targetId: row.id,
      type: 'created',
      title: `创建商机「${deal.name}」`,
      meta: { stageId: stageByName.get(visited[0]).id, stageName: visited[0] },
      actorId: DEV_USER_ID,
      createdAt,
    });
    for (const [moveIndex, toName] of moves.entries()) {
      const fromName = visited[moveIndex];
      pushActivity({
        targetType: 'opportunity',
        targetId: row.id,
        type: 'stage_changed',
        title: `阶段：${fromName} → ${toName}`,
        meta: { fromStageId: stageByName.get(fromName).id, toStageId: stageByName.get(toName).id },
        actorId: DEV_USER_ID,
        createdAt: moveDate(createdAt, end, moveIndex + 1, moves.length),
      });
    }
    if (deal.lostReason) {
      pushActivity({
        targetType: 'opportunity',
        targetId: row.id,
        type: 'updated',
        title: `记录输单原因：${LOST_REASON_LABELS[deal.lostReason] ?? deal.lostReason}`,
        meta: { lostReason: deal.lostReason },
        actorId: DEV_USER_ID,
        createdAt: new Date(end.getTime() + 60 * 60 * 1000),
      });
    }
    return row;
  });

  const notes = NOTES.map((note, index) => {
    const createdAt = daysAgo(note.daysAgo, 14);
    const target =
      note.companyIdx != null
        ? { targetType: 'company', targetId: companyIds[note.companyIdx] }
        : note.personIdx != null
          ? { targetType: 'person', targetId: personIds[note.personIdx] }
          : { targetType: 'opportunity', targetId: dealIds[note.dealIdx] };
    pushActivity({
      targetType: target.targetType,
      targetId: target.targetId,
      type: 'note_added',
      title: `添加备注「${note.body.slice(0, 40)}${note.body.length > 40 ? '…' : ''}」`,
      meta: { noteId: demoId(DEMO_ID_PREFIX.notes, index + 1) },
      actorId: DEV_USER_ID,
      createdAt,
    });
    return {
      id: demoId(DEMO_ID_PREFIX.notes, index + 1),
      workspaceId: defaultWorkspaceId,
      ...target,
      body: note.body,
      authorId: DEV_USER_ID,
      createdAt,
    };
  });

  const tasks = TASKS.map((task, index) => {
    const createdAt = task.createdAt;
    const target =
      task.companyIdx != null
        ? { targetType: 'company', targetId: companyIds[task.companyIdx] }
        : task.personIdx != null
          ? { targetType: 'person', targetId: personIds[task.personIdx] }
          : task.dealIdx != null
            ? { targetType: 'opportunity', targetId: dealIds[task.dealIdx] }
            : { targetType: null, targetId: null };
    const id = demoId(DEMO_ID_PREFIX.tasks, index + 1);
    if (target.targetType) {
      pushActivity({
        targetType: target.targetType,
        targetId: target.targetId,
        type: 'task_created',
        title: `新建任务「${task.title}」`,
        meta: { taskId: id },
        actorId: DEV_USER_ID,
        createdAt,
      });
    }
    const updatedAt = task.completedAt ?? createdAt;
    if (task.completedAt) {
      pushActivity({
        targetType: target.targetType,
        targetId: target.targetId,
        type: 'task_completed',
        title: `完成任务「${task.title}」`,
        meta: { taskId: id },
        actorId: DEV_USER_ID,
        createdAt: task.completedAt,
      });
    }
    return {
      id,
      workspaceId: defaultWorkspaceId,
      title: task.title,
      body: null,
      ...target,
      dueAt: task.dueAt,
      status: task.status ?? 'open',
      createdAt,
      updatedAt,
    };
  });

  const favorites = FAVORITES.map((favorite, index) => {
    const target =
      favorite.companyIdx != null
        ? { targetType: 'company', targetId: companyIds[favorite.companyIdx] }
        : favorite.personIdx != null
          ? { targetType: 'person', targetId: personIds[favorite.personIdx] }
          : { targetType: 'opportunity', targetId: dealIds[favorite.dealIdx] };
    return {
      id: demoId(DEMO_ID_PREFIX.favorites, index + 1),
      workspaceId: defaultWorkspaceId,
      userId: DEV_USER_ID,
      ...target,
      createdAt: favorite.createdAt,
    };
  });

  const emails = EMAILS.map((email, index) => {
    const target =
      email.personIdx != null
        ? { targetType: 'person', targetId: personIds[email.personIdx] }
        : { targetType: 'company', targetId: companyIds[email.companyIdx] };
    const person = email.personIdx != null ? PEOPLE[email.personIdx] : null;
    const company = email.companyIdx != null ? COMPANIES[email.companyIdx] : null;
    const outTo = person?.email ?? `info@${company.domain}`;
    const id = demoId(DEMO_ID_PREFIX.emails, index + 1);
    pushActivity({
      targetType: target.targetType,
      targetId: target.targetId,
      type: email.direction === 'out' ? 'email_sent' : 'email_received',
      title:
        email.direction === 'out'
          ? `发送邮件「${email.subject}」→ ${outTo}`
          : `收到邮件「${email.subject}」← ${email.fromAddr ?? person?.email ?? ''}`,
      meta: { emailId: id },
      actorId: DEV_USER_ID,
      createdAt: email.createdAt,
    });
    return {
      id,
      workspaceId: defaultWorkspaceId,
      direction: email.direction,
      fromAddr: email.direction === 'out' ? 'onboarding@resend.dev' : `王志强 <${person.email}>`,
      toAddr: email.direction === 'out' ? outTo : 'onboarding@resend.dev',
      subject: email.subject,
      body: email.body,
      isHtml: false,
      status: email.status,
      providerMessageId: email.providerMessageId,
      ...target,
      createdAt: email.createdAt,
    };
  });

  activities.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return {
    stages,
    columnTypes,
    workspaceIds,
    companies,
    people,
    opportunities,
    notes,
    tasks,
    favorites,
    emails,
    activities,
    contractColumns: { closedAt: hasClosedAt, lostReason: hasLostReason, stageEnteredAt: hasStageEnteredAt },
  };
}

// ---------------------------------------------------------------------------
// 写入与输出
// ---------------------------------------------------------------------------

async function deleteDemoRows(client) {
  let deleted = 0;
  for (const table of BUSINESS_TABLES) {
    deleted += await appendDemoNamespaceFilter(client, table);
  }
  return deleted;
}

async function applyPlan(client, plan) {
  await deleteDemoRows(client);
  await insertRows(client, 'companies', plan.companies);
  await insertRows(client, 'people', plan.people);
  await insertRows(client, 'opportunities', plan.opportunities);
  await insertRows(client, 'notes', plan.notes);
  await insertRows(client, 'tasks', plan.tasks);
  await insertRows(client, 'favorites', plan.favorites);
  await insertRows(client, 'emails', plan.emails);
  await insertRows(client, 'activities', plan.activities);
  // empty-demo 是隔离验收专用工作区：保持 9 张业务表全空（含管道阶段）
  await ensureEmptyWorkspaceClean(client, plan.workspaceIds.emptyId);
}

function planSummary(plan) {
  const open = plan.opportunities.filter((row) => {
    const stage = plan.stages.find((candidate) => candidate.id === row.stageId);
    return stage && !stage.isWon && !stage.isLost;
  }).length;
  const won = plan.opportunities.filter((row) => {
    const stage = plan.stages.find((candidate) => candidate.id === row.stageId);
    return stage?.isWon;
  }).length;
  const lost = plan.opportunities.filter((row) => {
    const stage = plan.stages.find((candidate) => candidate.id === row.stageId);
    return stage?.isLost;
  }).length;
  const createdDates = plan.opportunities.map((row) => new Date(row.createdAt).getTime());
  const span =
    createdDates.length > 0
      ? `${dateOnly(new Date(Math.min(...createdDates)))} ~ ${dateOnly(new Date(Math.max(...createdDates)))}`
      : '—';
  return { open, won, lost, span };
}

function printSummary(plan, { dryRun = false, target }) {
  const { open, won, lost, span } = planSummary(plan);
  const missing = Object.entries(plan.contractColumns)
    .filter(([, has]) => !has)
    .map(([name]) => name);
  console.log('');
  console.log(`${dryRun ? '📋 dry-run 数据计划（未写入任何行）' : '✅ 演示数据写入完成'}${target ? ` · 目标库 ${target}` : ''}`);
  console.log('─'.repeat(64));
  console.log(`  公司        ${plan.companies.length}`);
  console.log(`  联系人      ${plan.people.length}`);
  console.log(`  商机        ${plan.opportunities.length}（进行中 ${open} / 赢单 ${won} / 输单 ${lost}）`);
  console.log(`  备注 / 任务 / 收藏 / 邮件  ${plan.notes.length} / ${plan.tasks.length} / ${plan.favorites.length} / ${plan.emails.length}`);
  console.log(`  时间线事件  ${plan.activities.length}（含阶段流转与跟进事件）`);
  console.log(`  商机 createdAt 跨度  ${span}（近 6 个月）`);
  console.log(`  管道阶段    ${plan.stages.length} 个（default 工作区；复用/补齐，未清空）`);
  const ws = plan.workspaceIds;
  const pending = plan.workspaceExisting
    ? Object.entries(plan.workspaceExisting)
        .filter(([, exists]) => !exists)
        .map(([kind]) => kind)
    : [];
  console.log(`  工作区 A    default（全量演示）      id=${ws.defaultId}${pending.includes('default') ? '（dry-run：尚未创建，执行时会创建）' : ''}`);
  console.log(`  工作区 B    empty-demo（空数据，隔离验收） id=${ws.emptyId}${pending.includes('empty') ? '（dry-run：尚未创建，执行时会创建）' : ''}`);
  console.log('  成员关系    dev=owner@default；tenant-b=member@default / owner@empty-demo');
  if (missing.length) {
    console.log('');
    console.log(`⚠️  未检测到复盘契约列：${missing.join(' / ')}`);
    console.log('   本次只写基础数据；后端迁移落地后重跑 `pnpm db:seed` 可补 closedAt/lostReason/stageEnteredAt。');
  } else {
    console.log('  复盘契约列  closedAt / lostReason / stageEnteredAt 已写入');
  }
  if (!dryRun) {
    console.log('');
    console.log('  下一步：pnpm dev → http://localhost:3000（干净演示建议用 pnpm db:reset）');
    console.log('  说明：本脚本只管理演示命名空间内的数据，历史脏数据不会被清理；清库请用 pnpm db:reset。');
  }
  console.log('');
}

/** 统计非演示命名空间的数据（用于提示「历史脏数据未清理」） */
async function countNonDemoRows(client) {
  const counts = {};
  let total = 0;
  for (const table of BUSINESS_TABLES) {
    const result = await client.query(
      `SELECT count(*)::int AS count FROM ${qIdent(table)} WHERE id::text NOT LIKE $1`,
      [`${DEMO_ID_PREFIX[table]}-%`],
    );
    const count = result.rows[0]?.count ?? 0;
    if (count > 0) {
      counts[table] = count;
      total += count;
    }
  }
  return { total, counts };
}

/** 在同一事务内执行：身份/工作区/成员 → 阶段 → 契约列 → 构建 → 写入。调用方负责 BEGIN/COMMIT。 */
export async function seedDemoOnClient(client, { log = console.log } = {}) {
  await ensureProfiles(client);
  const workspaceIds = await ensureWorkspaces(client);
  await ensureMemberships(client, workspaceIds);
  const stages = await ensureStages(client, workspaceIds.defaultId);
  const columnTypes = await readOpportunityColumnTypes(client);
  const plan = buildPlan({ stages, columnTypes, workspaceIds });
  await applyPlan(client, plan);
  if (log) {
    printSummary(plan, { dryRun: false });
    const foreign = await countNonDemoRows(client);
    if (foreign.total > 0) {
      const detail = Object.entries(foreign.counts)
        .map(([table, count]) => `${table} ${count}`)
        .join(' / ');
      console.log(`⚠️  检测到 ${foreign.total} 条非演示数据（${detail}），本脚本不会清理。`);
      console.log('   需要干净演示请执行 pnpm db:reset（清空业务表后重灌）。');
      console.log('');
    }
  }
  return plan;
}

/** 独立入口：自己管理连接与事务；dryRun 时只读。 */
export async function runSeed({ dryRun = false } = {}) {
  const { client, target } = await openDatabase();
  try {
    await assertTablesExist(client);
    if (dryRun) {
      const workspaceIds = await readWorkspaceIds(client);
      const stages = await readStages(client, workspaceIds.defaultId);
      const effectiveStages = stages.length ? stages : defaultStageRows(workspaceIds.defaultId);
      const columnTypes = await readOpportunityColumnTypes(client);
      const plan = buildPlan({
        stages: effectiveStages,
        columnTypes,
        workspaceIds: { defaultId: workspaceIds.defaultId, emptyId: workspaceIds.emptyId },
      });
      plan.workspaceExisting = workspaceIds.exists;
      printSummary(plan, { dryRun: true, target });
      return plan;
    }
    await client.query('BEGIN');
    try {
      const plan = await seedDemoOnClient(client, { log: console.log });
      await client.query('COMMIT');
      return plan;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    await client.end();
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help') || args.has('-h')) {
    console.log(`用法：
  node scripts/seed-demo.mjs              写入/重建演示数据（幂等，固定 UUID 命名空间）
  node scripts/seed-demo.mjs --dry-run    只读：打印数据计划，不做任何写入
  node scripts/seed-demo.mjs --help       显示帮助

前置：先执行 pnpm db:migrate（002_workspaces.sql 建 workspaces/memberships 并给 9 表加 workspaceId）。
DATABASE_URL 默认 postgres://localhost:5432/crm（读取 .env.local）。
说明：默认工作区写入 8 公司 / 12 联系人 / 13 商机 / 备注 / 任务 / 收藏 / 邮件（createdAt 跨近 6 个月，
      Won/Lost 带 closedAt、Lost 带 lostReason）；另建 empty-demo 空工作区用于隔离验收。
      干净演示请用 pnpm db:reset。`);
    return;
  }
  await runSeed({ dryRun: args.has('--dry-run') });
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main().catch((error) => {
    console.error('');
    console.error('❌ seed 失败：', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
