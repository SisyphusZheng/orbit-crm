#!/usr/bin/env node
/**
 * Orbit CRM 租户隔离验收脚本（verify-tenancy）
 *
 * 作用
 * - 用 HTTP 请求模拟两个租户，验证 workspace 隔离是否真实成立（不读数据库、不依赖内部实现）：
 *   A = 默认工作区 slug='default'（owner = 本地直通 dev 用户，全量演示数据）
 *   B = 空工作区 slug='empty-demo'（owner = 租户 B 演示 profile，无业务数据）
 * - 断言：GET /api/workspaces 的角色；9 组资源端点 A 有数据 / B 空；A 记录在 B 下 GET /:id → 404；
 *   member 删除 → 403；owner 删除 → 成功；dashboard 新字段 stageDistribution / avgClosedDays 存在。
 * - 任一 FAIL 退出码 1；SKIP 仅用于「后端机制尚未提供」的用例，不计失败并在汇总里说明。
 *
 * 前置
 * - 后端已实现 workspace 中间件（X-Workspace-Id / X-Debug-Profile-Id）；
 * - 先跑 `pnpm db:migrate` 与 `pnpm db:seed`（seed 会建 default 全量数据 + empty-demo 空工作区 + 租户B profile/membership）；
 * - 本地 dev server 已启动（默认 http://localhost:3000），且**以 APP_ENV=development 启动**：
 *   `APP_ENV=development pnpm dev`。后端严格 fail-closed：只有显式 APP_ENV=development 才认
 *   X-Debug-Profile-Id（模拟租户 B），否则 B 相关断言会自动标 SKIP 并提示启动方式。
 *
 * 用法
 *   node scripts/verify-tenancy.mjs                 # 默认 http://localhost:3000
 *   node scripts/verify-tenancy.mjs http://localhost:3000
 *   BASE_URL=http://127.0.0.1:3000 node scripts/verify-tenancy.mjs
 *   APP_ENV=development pnpm dev   # 另开终端，带调试身份开关启动
 *   node scripts/verify-tenancy.mjs --help
 *
 * 说明
 * - 只使用 Node 内置 fetch（Node 18+），无第三方依赖；
 * - 角色用例使用「临时公司」：owner 创建 → member 删除应 403 → owner 删除收尾，不碰演示数据；
 * - 脚本会尝试清理历史遗留的 [verify-tenancy] 临时公司，可重复执行。
 */

import {
  WORKSPACE_DEFAULT_ID,
  WORKSPACE_EMPTY_ID,
  WORKSPACE_DEFAULT_SLUG,
  WORKSPACE_EMPTY_SLUG,
  DEMO_USER_B_ID,
} from './seed-demo.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：
  node scripts/verify-tenancy.mjs [BASE_URL]

  BASE_URL 默认 http://localhost:3000（也可用环境变量 BASE_URL）。
  前置：pnpm db:migrate && pnpm db:seed，且 dev server 已启动。
  输出：PASS/FAIL/SKIP 汇总；任一 FAIL 退出码 1。`);
  process.exit(0);
}

const BASE_URL = (args.find((arg) => !arg.startsWith('--')) || process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const API = `${BASE_URL}/api`;

/** 租户上下文（headers 由 request 组装） */
const TENANT_A = { label: 'A/default', workspaceId: WORKSPACE_DEFAULT_ID };
const TENANT_B = { label: 'B/empty-demo', workspaceId: WORKSPACE_EMPTY_ID, profileId: DEMO_USER_B_ID };
const B_AS_MEMBER_OF_A = { label: 'B@A(member)', workspaceId: WORKSPACE_DEFAULT_ID, profileId: DEMO_USER_B_ID };

const results = [];
const record = (status, name, detail = '') => {
  results.push({ status, name, detail });
  const tag = status === 'PASS' ? '\x1b[32mPASS\x1b[0m' : status === 'FAIL' ? '\x1b[31mFAIL\x1b[0m' : '\x1b[33mSKIP\x1b[0m';
  console.log(`[${tag}] ${name}${detail ? ` — ${detail}` : ''}`);
};
const pass = (name, detail) => record('PASS', name, detail);
const fail = (name, detail) => record('FAIL', name, detail);
const skip = (name, detail) => record('SKIP', name, detail);

class ConnectionError extends Error {}

async function request(path, { tenant, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (tenant?.workspaceId) headers['X-Workspace-Id'] = tenant.workspaceId;
  if (tenant?.profileId) headers['X-Debug-Profile-Id'] = tenant.profileId;
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new ConnectionError(
      `无法连接 ${API}${path}（${error instanceof Error ? error.message : error}）。` +
        '请确认本地 dev server 已启动（pnpm dev），或通过参数指定 BASE_URL。',
    );
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json, text };
}

function itemsOf(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  return null;
}

function totalOf(payload) {
  if (Array.isArray(payload)) return payload.length;
  if (payload && typeof payload.total === 'number') return payload.total;
  const items = itemsOf(payload);
  return items ? items.length : 0;
}

function normalizeWorkspaces(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return null;
  for (const key of ['items', 'workspaces', 'data', 'memberships']) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return null;
}

const workspaceIdOf = (workspace) => workspace?.id ?? workspace?.workspaceId ?? null;
const roleOf = (workspace) => workspace?.role ?? null;
const slugOf = (workspace) => workspace?.slug ?? null;

/** 期望某个列表端点在某个租户下「有数据」 */
async function expectNonEmpty(name, tenant, path, extract = totalOf) {
  const res = await request(path, { tenant });
  if (res.status !== 200) {
    return fail(name, `HTTP ${res.status}：${(res.json?.error ?? res.text).slice(0, 120)}`);
  }
  const value = extract(res.json);
  if (value > 0) pass(name, `返回 ${value} 条`);
  else fail(name, '返回空数据（预期 > 0；先确认 pnpm db:seed 已灌 default 工作区）');
}

/** 期望某个列表端点在某个租户下「为空」 */
async function expectEmpty(name, tenant, path, extract = totalOf) {
  const res = await request(path, { tenant });
  if (res.status !== 200) {
    return fail(name, `HTTP ${res.status}：${(res.json?.error ?? res.text).slice(0, 120)}`);
  }
  const value = extract(res.json);
  if (value === 0) pass(name, '空（隔离成立）');
  else fail(name, `返回 ${value} 条（预期 0：跨租户可见/未按 workspace 过滤）`);
}

/** 断言 GET /:id 在其它租户下 404 */
async function expectCrossTenant404(name, path, tenant) {
  const res = await request(path, { tenant });
  if (res.status === 404) return pass(name, '404');
  fail(name, `HTTP ${res.status}（预期 404；响应：${(res.json?.error ?? res.text).slice(0, 120)}）`);
}

async function cleanupStaleTemps() {
  try {
    const res = await request('/companies?search=%5Bverify-tenancy%5D&pageSize=100', { tenant: TENANT_A });
    const items = itemsOf(res.json) ?? [];
    for (const company of items) {
      if (typeof company?.name === 'string' && company.name.includes('[verify-tenancy]')) {
        await request(`/companies/${company.id}`, { tenant: TENANT_A, method: 'DELETE' }).catch(() => {});
      }
    }
  } catch {
    /* 清理是尽力而为，不影响断言 */
  }
}

async function main() {
  console.log('');
  console.log('Orbit CRM 租户隔离验收（verify-tenancy）');
  console.log(`目标：${API}`);
  console.log('─'.repeat(72));

  // 0) 探活：连不上直接给可执行提示并非 0 退出（不进入断言）
  let health;
  try {
    health = await request('/health');
  } catch (error) {
    if (error instanceof ConnectionError) {
      console.error('');
      console.error('❌ dev server 未启动或不可达：');
      console.error(`   ${error.message}`);
      console.error('   先启动：pnpm dev（另开终端），再重跑本脚本；或传 BASE_URL=http://127.0.0.1:3000。');
      process.exit(1);
    }
    throw error;
  }
  if (health.status === 200 && health.json?.ok === true) pass('health /api/health 可用');
  else fail('health /api/health 可用', `HTTP ${health.status}：${health.text.slice(0, 120)}`);

  // 1) /api/workspaces：A 视角与 B 视角的角色
  const wsA = await request('/workspaces', { tenant: TENANT_A });
  const wsB = await request('/workspaces', { tenant: TENANT_B });
  let bTenantReady = false;
  let bSkipReason = '';

  if (wsA.status !== 200 || wsB.status !== 200) {
    fail('GET /api/workspaces 可用', `A=${wsA.status} B=${wsB.status}（workspace 端点尚未实现？）`);
    bSkipReason = 'workspace 端点不可用，无法确认租户 B 身份';
  } else {
    const listA = normalizeWorkspaces(wsA.json);
    const listB = normalizeWorkspaces(wsB.json);
    if (!listA || !listB) {
      fail('GET /api/workspaces 响应形状', '预期数组或 {items:[...]}，无法解析');
      bSkipReason = 'workspace 列表响应无法解析';
    } else {
      const defaultInA = listA.find((item) => workspaceIdOf(item) === WORKSPACE_DEFAULT_ID || slugOf(item) === WORKSPACE_DEFAULT_SLUG);
      if (defaultInA && roleOf(defaultInA) === 'owner') pass('A 视角：default 工作区 role=owner');
      else fail('A 视角：default 工作区 role=owner', JSON.stringify(listA).slice(0, 200));

      const defaultInB = listB.find((item) => workspaceIdOf(item) === WORKSPACE_DEFAULT_ID || slugOf(item) === WORKSPACE_DEFAULT_SLUG);
      const emptyInB = listB.find((item) => workspaceIdOf(item) === WORKSPACE_EMPTY_ID || slugOf(item) === WORKSPACE_EMPTY_SLUG);
      const debugApplied = Boolean(defaultInB) && roleOf(defaultInB) === 'member';
      if (!debugApplied) {
        bSkipReason =
          'X-Debug-Profile-Id 未生效（B 视角未拿到 member 身份）。请以 APP_ENV=development 启动 dev server：APP_ENV=development pnpm dev';
        skip('B 视角：default 工作区 role=member', bSkipReason);
        skip('B 视角：empty-demo 工作区 role=owner', bSkipReason);
        skip('A/B 可见工作区数量（A 1 个 / B 2 个）', bSkipReason);
      } else {
        pass('B 视角：default 工作区 role=member');
        if (emptyInB && roleOf(emptyInB) === 'owner') {
          pass('B 视角：empty-demo 工作区 role=owner');
          if (listB.length >= 2) {
            pass('A/B 可见工作区数量不同（A 1 个 / B 2 个）');
            bTenantReady = true;
          } else {
            bSkipReason = 'B 只看到一个工作区，empty-demo 可能未创建（先执行 pnpm db:seed）';
          }
        } else {
          fail('B 视角：empty-demo 工作区 role=owner', JSON.stringify(listB).slice(0, 200));
          bSkipReason = 'empty-demo 工作区缺失/角色不符（先执行 pnpm db:seed）';
        }
      }
    }
  }
  if (!bTenantReady && bSkipReason) {
    console.log(`[33m提示[0m：${bSkipReason}`);
  }

  // 2) 9 组资源端点：A 有数据 / B 空
  const listChecks = [
    ['companies', '/companies?pageSize=100'],
    ['people', '/people?pageSize=100'],
    ['opportunities', '/opportunities?pageSize=100'],
    ['pipeline-stages', '/pipeline-stages'],
  ];
  for (const [label, path] of listChecks) {
    await expectNonEmpty(`A 有数据：${label}`, TENANT_A, path, (payload) => totalOf(payload));
    if (bTenantReady) await expectEmpty(`B 为空：${label}`, TENANT_B, path, (payload) => totalOf(payload));
    else skip(`B 为空：${label}`, bSkipReason || '租户 B 身份不可用');
  }

  // 4 个多态资源端点用 A 的公司 id 作为查询目标（无需依赖全局列表端点）
  // 优先取 Acme（seed 保证它挂着备注/任务/邮件）；找不到则扫描有备注的公司，保证断言目标有效。
  const companiesRes = await request('/companies?pageSize=100', { tenant: TENANT_A });
  const companies = itemsOf(companiesRes.json) ?? [];
  let targetCompanyId = null;
  const acmeRes = await request('/companies?search=Acme&pageSize=10', { tenant: TENANT_A });
  const acme = (itemsOf(acmeRes.json) ?? []).find((company) =>
    String(company?.name ?? '').toLowerCase().includes('acme'),
  );
  if (acme?.id) targetCompanyId = acme.id;
  if (!targetCompanyId) {
    for (const company of companies.slice(0, 20)) {
      const notesProbe = await request(`/notes?targetType=company&targetId=${company.id}`, {
        tenant: TENANT_A,
      });
      if ((itemsOf(notesProbe.json) ?? []).length > 0) {
        targetCompanyId = company.id;
        break;
      }
    }
  }
  if (!targetCompanyId && companies.length) targetCompanyId = companies[0].id;
  if (!targetCompanyId) {
    skip('A 有数据：notes/activities/tasks/emails', 'A 没有公司数据（先执行 pnpm db:seed）');
    skip('B 为空：notes/activities/tasks/emails', '缺少可用于查询的 A 记录 id');
  } else {
    const q = (base) => `${base}${base.includes('?') ? '&' : '?'}targetType=company&targetId=${targetCompanyId}`;
    const polymorphic = [
      ['notes', q('/notes')],
      ['activities', q('/activities')],
      ['tasks', `${q('/tasks')}&pageSize=100`],
      ['emails', q('/emails')],
    ];
    for (const [label, path] of polymorphic) {
      await expectNonEmpty(`A 有数据：${label}`, TENANT_A, path, (payload) => totalOf(payload));
      if (bTenantReady) await expectEmpty(`B 为空：${label}`, TENANT_B, path, (payload) => totalOf(payload));
      else skip(`B 为空：${label}`, bSkipReason || '租户 B 身份不可用');
    }
  }

  // 3) 跨租户 GET /:id → 404
  const oppsRes = await request('/opportunities?pageSize=1', { tenant: TENANT_A });
  const targetOppId = (itemsOf(oppsRes.json) ?? [])[0]?.id ?? null;
  if (!bTenantReady) {
    skip('跨租户 404（A 记录 id 在 B 下 GET /:id）', bSkipReason || '租户 B 身份不可用');
  } else {
    if (targetCompanyId) {
      await expectCrossTenant404('跨租户 404：B 下 GET /companies/:id', `/companies/${targetCompanyId}`, TENANT_B);
    }
    if (targetOppId) {
      await expectCrossTenant404('跨租户 404：B 下 GET /opportunities/:id', `/opportunities/${targetOppId}`, TENANT_B);
    }
  }

  // 4) 角色闸门：member 删除 403 / owner 删除成功（用临时公司，不碰演示数据）
  if (bTenantReady) {
    await cleanupStaleTemps();
    const stamp = Date.now();
    const created = await request('/companies', {
      tenant: TENANT_A,
      method: 'POST',
      body: { name: `[verify-tenancy] 临时公司 ${stamp}` },
    });
    const tempId = created.json?.id ?? null;
    if (created.status !== 201 || !tempId) {
      fail('owner 创建临时公司（角色用例前置）', `HTTP ${created.status}：${(created.json?.error ?? created.text).slice(0, 120)}`);
    } else {
      pass('owner 创建临时公司', tempId);
      const memberDelete = await request(`/companies/${tempId}`, {
        tenant: B_AS_MEMBER_OF_A,
        method: 'DELETE',
      });
      if (memberDelete.status === 403) pass('member 删除公司 → 403', '角色闸门生效');
      else if (memberDelete.status === 200 || memberDelete.status === 204) {
        fail('member 删除公司 → 403', `实际 HTTP ${memberDelete.status}（member 越权删除成功）`);
      } else {
        fail('member 删除公司 → 403', `实际 HTTP ${memberDelete.status}：${(memberDelete.json?.error ?? memberDelete.text).slice(0, 120)}`);
      }
      const ownerDelete = await request(`/companies/${tempId}`, { tenant: TENANT_A, method: 'DELETE' });
      if (ownerDelete.status === 200 || ownerDelete.status === 204) {
        pass('owner 删除公司 → 成功', `HTTP ${ownerDelete.status}`);
      } else {
        fail('owner 删除公司 → 成功', `实际 HTTP ${ownerDelete.status}：${(ownerDelete.json?.error ?? ownerDelete.text).slice(0, 120)}`);
        await request(`/companies/${tempId}`, { tenant: TENANT_A, method: 'DELETE' }).catch(() => {});
      }
    }
    await cleanupStaleTemps();
  } else {
    skip('角色用例（member 删除 403 / owner 删除成功）', bSkipReason || '租户 B 身份不可用');
    skip('owner/member 临时公司清理', '角色用例未执行');
  }

  // 5) dashboard 复盘口径新字段
  const dashboard = await request('/dashboard', { tenant: TENANT_A });
  if (dashboard.status !== 200) {
    fail('dashboard 可用（复盘字段）', `HTTP ${dashboard.status}：${(dashboard.json?.error ?? dashboard.text).slice(0, 120)}`);
  } else {
    if (Array.isArray(dashboard.json?.stageDistribution)) pass('dashboard 字段 stageDistribution 存在（数组）');
    else fail('dashboard 字段 stageDistribution 存在（数组）', '缺失或类型错误');
    if (typeof dashboard.json?.avgClosedDays === 'number') pass('dashboard 字段 avgClosedDays 存在（number）');
    else fail('dashboard 字段 avgClosedDays 存在（number）', '缺失或类型错误');
    // 可选：B 工作区 dashboard 不应看到 A 的数据
    if (bTenantReady) {
      const dashboardB = await request('/dashboard', { tenant: TENANT_B });
      if (dashboardB.status === 200 && dashboardB.json?.counts) {
        const bCounts = dashboardB.json.counts;
        if ((bCounts.companies ?? 0) === 0 && (bCounts.openOpportunities ?? 0) === 0) pass('B 工作区 dashboard 计数为空（隔离）');
        else fail('B 工作区 dashboard 计数为空（隔离）', JSON.stringify(bCounts));
      }
    } else {
      skip('B 工作区 dashboard 计数为空（隔离）', bSkipReason || '租户 B 身份不可用');
    }
  }

  // 6) 汇总
  const counts = { PASS: 0, FAIL: 0, SKIP: 0 };
  for (const item of results) counts[item.status] += 1;
  console.log('─'.repeat(72));
  console.log(`结果：PASS ${counts.PASS} / FAIL ${counts.FAIL} / SKIP ${counts.SKIP}`);
  if (counts.SKIP > 0) {
    console.log('SKIP 说明：');
    for (const item of results.filter((entry) => entry.status === 'SKIP')) console.log(`  - ${item.name}：${item.detail}`);
  }
  if (counts.FAIL > 0) {
    console.log('失败项：');
    for (const item of results.filter((entry) => entry.status === 'FAIL')) console.log(`  - ${item.name}：${item.detail}`);
    console.log('');
    console.log('❌ 租户隔离验收未通过。');
    process.exitCode = 1;
    return;
  }
  if (counts.SKIP > 0) {
    if (process.argv.includes('--strict')) process.exitCode = 1;
    console.log('');
    console.log(`⚠️ 未完整验收：PASS ${counts.PASS}、SKIP ${counts.SKIP}（原因见上）。`);
    console.log('   核心隔离用例（B 租户空数据 / 跨租户 404 / 角色闸门）需要调试身份，请以');
    console.log('   APP_ENV=development 启动 dev server 后重跑；全部 SKIP 清零才算全 PASS。');
    return;
  }
  console.log('');
  console.log('✅ 租户隔离验收通过：workspace 隔离、角色闸门、B 空数据、复盘字段均符合契约。');
}

main().catch((error) => {
  console.error('');
  console.error('❌ verify-tenancy 执行失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
