#!/usr/bin/env node
// Rebuild only explicitly designated local demonstration data; no existing DB is assumed safe.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { assertDemoDatabase, loadEnvFile, openDatabase, WORKSPACE_DEFAULT_ID } from './seed-demo.mjs';

assert.ok(process.argv.includes('--reset'), '此命令重置两个演示工作区；确认后传入 --reset');
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), '演示准备仅支持本地服务');
loadEnvFile();
const database = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(database.hostname), '演示准备仅支持本地数据库');
const { client } = await openDatabase();
const probe = randomUUID();
try {
  await assertDemoDatabase(client);
  await client.query('INSERT INTO companies (id,name,"workspaceId") VALUES ($1,$2,$3)', [probe, '连接核对', WORKSPACE_DEFAULT_ID]);
  const response = await fetch(new URL(`/api/companies/${probe}`, base), { headers: { 'X-Workspace-Id': WORKSPACE_DEFAULT_ID } });
  assert.equal(response.status, 200, '服务未连接到指定演示库；未执行重置');
  assert.equal((await response.json()).id, probe, '服务未连接到指定演示库；未执行重置');
} finally {
  await client.query('DELETE FROM companies WHERE id=$1', [probe]);
  await client.end();
}
function run(script, args, env = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', env: { ...process.env, ...env, BASE_URL: base.href } });
  if (result.status !== 0) throw new Error(`${script} 失败，请检查专用演示库后重新运行。`);
}
run('scripts/reset-demo.mjs', ['--yes']);
run('scripts/verify-lifecycle-flow.mjs', [], { CRM_JOURNEY_MARKER: '演示' });
console.log('海岳制造演示已准备。进入合同台账，选择“海岳年度合同 演示”查看客户履约。');
