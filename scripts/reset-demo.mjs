#!/usr/bin/env node
/**
 * Orbit CRM 演示数据复位（reset）
 *
 * 作用
 * - 打印将清空的业务表及当前行数 → 清空 → 调用 scripts/seed-demo.mjs 重灌一份干净、时间有纵深的演示数据。
 * - workspace-aware：清空 8 张业务数据表；保留 profiles / workspaces / memberships /
 *   pipeline_stages（身份、工作区、成员、管道配置不清空；由 seed 幂等 upsert 与补种）。
 *   seed 会重建 default 工作区全量演示数据，并保证 empty-demo 隔离验收工作区保持 0 业务数据。
 * - 全程单事务：清空或重建任一步失败都会回滚，不会留下半套数据。
 *
 * 用法
 *   node scripts/reset-demo.mjs --dry-run     只读：打印将清空的表与行数，不清空、不写入
 *   node scripts/reset-demo.mjs               交互确认后执行（终端里会要求输入 yes）
 *   node scripts/reset-demo.mjs --yes         跳过交互确认（CI / 无 TTY 环境必须带）
 *   node scripts/reset-demo.mjs --purge-profiles  连 profiles 一起清空（默认保留）
 *   node scripts/reset-demo.mjs --help
 *
 * 对应 package.json：pnpm db:reset（等价于本脚本；终端下会交互确认）。
 * 执行前请确认已备份：本操作会删除 companies / people / opportunities / notes / tasks /
 * activities / favorites / emails 的全部行（所有工作区），以及（可选）profiles。
 * 不清空 workspaces / memberships / pipeline_stages；如需重建工作区请用迁移/手工处理。
 */

import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  BUSINESS_TABLES,
  KEEP_TABLES,
  assertTablesExist,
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

async function countRows(client, table) {
  const result = await client.query(`SELECT count(*)::int AS count FROM "${table}"`);
  return result.rows[0]?.count ?? 0;
}

async function printTableCounts(client, tables, { title }) {
  console.log(title);
  let total = 0;
  for (const table of tables) {
    try {
      const count = await countRows(client, table);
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
    const answer = (await rl.question(`将${actionDescription}：清空全部演示业务表并重灌数据，输入 yes 继续：`)).trim().toLowerCase();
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
  node scripts/reset-demo.mjs --purge-profiles 连 profiles 一起清空（默认保留）
  node scripts/reset-demo.mjs --help

默认保留：${KEEP_TABLES.join(' / ')}；清空：${BUSINESS_TABLES.join(' / ')}。
清空后会自动调用 seed-demo 重灌 default 工作区的 8 公司 / 12 联系人 / 13 商机 / 备注 / 任务 / 收藏 / 邮件，
并保证 empty-demo 工作区保持为空（隔离验收用）。`);
    return;
  }

  const truncateTables = options.purgeProfiles
    ? [...BUSINESS_TABLES, 'profiles']
    : [...BUSINESS_TABLES];
  const keptTables = KEEP_TABLES.filter((table) => !truncateTables.includes(table));

  const { client, target } = await openDatabase();
  try {
    await assertTablesExist(client);
    console.log('');
    console.log(`Orbit CRM 演示数据复位 · 目标库 ${target}`);
    console.log('─'.repeat(64));

    const total = await printTableCounts(client, truncateTables, { title: '将要清空的表（当前行数）：' });
    if (keptTables.length) {
      await printTableCounts(client, keptTables, { title: '保留的表（身份 / 工作区 / 成员 / 管道配置，不清空）：' });
    }
    console.log('');
    console.log(`合计将删除 ${total} 行；清空后按 seed-demo 数据计划重建（default 全量 + empty-demo 空）。`);
    console.log('说明：workspaces/memberships 由 seed 幂等 upsert；pipeline_stages 保留并在缺失时补种，');
    console.log('      empty-demo 的业务数据会由 seed 清空，保证隔离验收稳定。');

    if (options.dryRun) {
      console.log('');
      console.log('📋 dry-run：未清空、未写入任何数据。');
      console.log('');
      return;
    }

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
      await client.query(`TRUNCATE TABLE ${truncateTables.map((table) => `"${table}"`).join(', ')}`);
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
