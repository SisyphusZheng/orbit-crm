#!/usr/bin/env node
// 使用已播种的专用本地演示库；仅撤销本次夹具新增的成员关系。
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
const databaseURL = new URL(process.env.DATABASE_URL);
const loopback = ['127.0.0.1', '[::1]', 'localhost'];
assert.ok(loopback.includes(baseURL.hostname) && loopback.includes(databaseURL.hostname), '需要本地验收实例');
assert.match(databaseURL.pathname, /^\/orbit_demo_\w+$/);

const memberId = '00000000-0000-4000-8000-0000000000c1';
const member = { 'X-Debug-Profile-Id': memberId };
const workspaceName = `邀请验收 ${randomUUID().slice(0, 8)}`;

async function request(status, path, { body, headers } = {}) {
  const response = await fetch(new URL(`/api${path}`, baseURL), {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, status, path);
  return response.json();
}

const target = await request(200, '/me', { headers: member });
assert.equal(target.id, memberId);
const { id } = await request(201, '/workspaces', { body: { name: workspaceName } });
const scope = { 'X-Workspace-Id': id };
const before = await request(200, '/workspaces', { headers: member });
assert.equal(before.some((workspace) => workspace.id === id), false);

const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const ownerPage = await browser.newPage({ baseURL: baseURL.href });
  await ownerPage.goto(`/dashboard?workspace=${id}`);
  await ownerPage.getByRole('button', { name: `Orbit CRM ${workspaceName}，选择工作区`, exact: true }).click();
  await ownerPage.getByRole('menuitem', { name: '邀请成员' }).click();
  const inviteDialog = ownerPage.getByRole('dialog', { name: '邀请成员' });
  await inviteDialog.getByLabel(/受邀邮箱/).fill(target.email.toUpperCase());
  await inviteDialog.getByRole('button', { name: '生成邀请链接' }).click();
  const link = new URL(await inviteDialog.getByLabel('邀请链接').inputValue());
  const token = new URLSearchParams(link.hash.slice(1)).get('token');
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(link.search, '');
  await request(403, '/workspace-invitations/accept', { body: { token } });

  const invitedPage = await browser.newPage({ baseURL: baseURL.href, extraHTTPHeaders: member, viewport: { width: 390, height: 900 } });
  await invitedPage.goto(link.href);
  await invitedPage.getByRole('button', { name: '接受邀请' }).click();
  await invitedPage.waitForURL(/\/dashboard$/);
  await invitedPage.getByRole('button', { name: '打开工作区导航' }).click();
  await invitedPage.getByRole('button', { name: `Orbit CRM ${workspaceName}，选择工作区`, exact: true }).waitFor();
  assert.equal(await invitedPage.evaluate(() => document.documentElement.scrollWidth), 390);

  const after = await request(200, '/workspaces', { headers: member });
  assert.equal(after.find((workspace) => workspace.id === id).role, 'member');
  await request(403, '/workspace-invitations', { headers: { ...scope, ...member }, body: { email: target.email } });
  const replays = await Promise.all([1, 2].map(() =>
    request(200, '/workspace-invitations/accept', { headers: member, body: { token } }),
  ));
  assert.deepEqual(replays, [1, 2].map(() => ({ workspaceId: id, profileId: memberId })));

  const db = new pg.Client({ connectionString: databaseURL.href });
  await db.connect();
  try {
    const membership = await db.query(
      'SELECT 1 FROM memberships WHERE "workspaceId" = $1 AND "userId" = $2', [id, memberId],
    );
    assert.equal(membership.rowCount, 1);
    const digest = await db.query('SELECT "tokenHash" FROM workspace_invitations WHERE "workspaceId" = $1', [id]);
    assert.equal(digest.rowCount, 1);
    assert.equal(digest.rows[0].tokenHash, createHash('sha256').update(token).digest('hex'));
    const revoke = await db.query(
      `DELETE FROM memberships AS member USING workspaces AS workspace
        WHERE member."workspaceId" = workspace.id AND workspace.id = $1
          AND workspace.name = $2 AND member."userId" = $3`,
      [id, workspaceName, memberId],
    );
    assert.equal(revoke.rowCount, 1);
  } finally {
    await db.end();
  }
  await request(410, '/workspace-invitations/accept', { headers: member, body: { token } });
  console.log('工作区邀请验收通过：浏览器生成和接受、同邮箱绑定、默认成员角色、令牌摘要、重放及撤权。');
} finally {
  await browser.close();
}
