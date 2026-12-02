#!/usr/bin/env node
/** 清空指定演示库中 default 与 empty-demo 的业务记录并事务性重灌。 */

import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  BUSINESS_TABLES,
  KEEP_TABLES,
  assertTablesExist,
  assertDemoDatabase,
  readWorkspaceIds,
  openDatabase,
  seedDemoOnClient,
} from './seed-demo.mjs';

function parseArgs(argv) {
  const args = new Set(argv);
  return {
    help: args.has('--help') || args.has('-h'),
    dryRun: args.has('--dry-run'),
    yes: args.has('--yes') || args.has('-y'),
    purgeProfiles: args.has('--purge-profiles'),
  };
}

async function countRows(client, table, workspaceIds) {
  const result = await client.query(`SELECT count(*)::int AS count FROM "${table}" WHERE "workspaceId" = ANY($1::uuid[])`, [workspaceIds]);
  return result.rows[0]?.count ?? 0;
}

async function printTableCounts(client, tables, { title, workspaceIds }) {
  console.log(title);
  let total = 0;
  for (const table of tables) {
    try {
      const count = await countRows(client, table, workspaceIds);
      total += count;
      console.log(`  ${table.padEnd(16)} ${count} 行`);
    } catch (error) {
      console.log(`  ${table.padEnd(16)} 读取失败：${error instanceof Error ? error.message : error}`);
    }
  }
  return total;
}

async function confirm(actionDescription) {
  if (!input.isTTY) {
    console.error('');
    console.error('❌ 当前环境不是交互终端，拒绝在未确认的情况下清库。');
    console.error('   如确认要执行，请加 --yes（例如：node scripts/reset-demo.mjs --yes）。');
    return false;
  }
  const rl = readline.createInterface({ input, output });
  try {
    const answer = (await rl.question(`将${actionDescription}：清空两个演示工作区业务数据并重灌数据，输入 yes 继续：`)).trim().toLowerCase();
    return answer === 'yes' || answer === 'y';
  } finally {
    rl.close();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log(`用法：
  node scripts/reset-demo.mjs --dry-run        只读：打印将清空的表与行数
  node scripts/reset-demo.mjs                  交互确认后执行
  node scripts/reset-demo.mjs --yes            跳过交互确认（无 TTY 环境必须带）
  node scripts/reset-demo.mjs --help

默认保留：${KEEP_TABLES.join(' / ')}；清空：${BUSINESS_TABLES.join(' / ')}。
清空后会自动调用 seed-demo 重灌 default 工作区的 8 公司 / 12 联系人 / 13 商机 / 备注 / 任务 / 收藏 / 邮件，
并保证 empty-demo 工作区保持为空（隔离验收用）。`);
    return;
  }

  if (options.purgeProfiles) throw new Error('不支持清空 profiles；请另建专用演示库。');
  const truncateTables = [...BUSINESS_TABLES];
  const { client, target } = await openDatabase();
  try {
    await assertTablesExist(client);
    console.log('');
    console.log(`Orbit CRM 演示数据复位 · 目标库 ${target}`);
    console.log('─'.repeat(64));

    const ids = await readWorkspaceIds(client);
    const workspaceIds = [ids.exists.default ? ids.defaultId : null, ids.exists.empty ? ids.emptyId : null].filter(Boolean);
    const optionalTables = [];
    for (const table of ['delivery_risk_followups', 'delivery_usage_signals', 'contract_scope_changes', 'ai_suggestion_events', 'ai_suggestions', 'procurement_roles', 'deal_discovery', 'delivery_projects', 'contract_handoffs', 'contract_term_approvals', 'contract_sales', 'leads', 'contracts']) {
      const result = await client.query('SELECT to_regclass($1) AS name', [`public.${table}`]);
      if (result.rows[0].name) optionalTables.push(table);
    }
    const tables = [...optionalTables, ...truncateTables];
    const total = await printTableCounts(client, tables, { title: '两个演示工作区将删除的行：', workspaceIds });
    console.log(`合计 ${total} 行；其他工作区保留。`);

    if (options.dryRun) {
      console.log('');
      console.log('📋 dry-run：未清空、未写入任何数据。');
      console.log('');
      return;
    }

    await assertDemoDatabase(client);
    if (!options.yes) {
      const confirmed = await confirm('重置演示数据');
      if (!confirmed) {
        console.log('已取消，未做任何修改。');
        return;
      }
    }

    console.log('');
    console.log('开始清空并重建…');
    await client.query('BEGIN');
    try {
      for (const table of tables) {
        await client.query(`DELETE FROM "${table}" WHERE "workspaceId" = ANY($1::uuid[])`, [workspaceIds]);
      }
      await seedDemoOnClient(client, { log: console.log });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }

    console.log('✅ reset 完成：演示数据已重建。');
    console.log('   下一步：pnpm dev → http://localhost:3000');
    console.log('');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('');
  console.error('❌ reset 失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
