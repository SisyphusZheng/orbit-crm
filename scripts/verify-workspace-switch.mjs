#!/usr/bin/env node
// 使用已播种的专用本地演示库；只撤销本次创建的工作区成员关系。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
const databaseURL = new URL(process.env.DATABASE_URL);
const loopback = ['127.0.0.1', '[::1]', 'localhost'];
assert.ok(loopback.includes(baseURL.hostname), '需要本地验收实例');
assert.ok(loopback.includes(databaseURL.hostname) && /^\/orbit_demo_\w+$/.test(databaseURL.pathname), '需要专用本地演示库');

const actor = '00000000-0000-0000-0000-000000000000';
const defaultId = '00000000-0000-4000-8000-0000000000aa';
const fixtureB = '00000000-0000-4000-8000-0000000000b1';
const actorB = '00000000-0000-4000-8000-0000000000c1';
const suffix = randomUUID().slice(0, 8);
const workspaceName = `独立合同试点 ${suffix}`;
const markerName = `第二工作区新公司 ${suffix}`;
const delayedName = `原工作区在途公司 ${suffix}`;
const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });

function switcher(page, name) {
  return page.getByRole('button', { name: `Orbit CRM ${name}，选择工作区`, exact: true });
}

async function beginCompany(page, name) {
  await page.getByRole('button', { name: '新建公司', exact: true }).first().click();
  const form = page.getByRole('dialog', { name: '新建公司', exact: true });
  await form.getByLabel('名称 *').fill(name);
  await form.getByRole('button', { name: '创建', exact: true }).click();
  return form;
}

async function list(context, workspaceId, search = '') {
  const response = await context.request.get(`/api/companies?search=${encodeURIComponent(search)}`, {
    headers: { 'X-Workspace-Id': workspaceId },
  });
  assert.equal(response.status(), 200);
  assert.match(response.headers()['cache-control'], /no-store/);
  return response.json();
}

async function revokeFixture(id) {
  const db = new pg.Client({ connectionString: databaseURL.href });
  await db.connect();
  try {
    const result = await db.query(
      `DELETE FROM memberships AS member USING workspaces AS workspace
        WHERE member."workspaceId" = workspace.id AND workspace.id = $1
          AND workspace.name = $2 AND member."userId" = $3`,
      [id, workspaceName, actor],
    );
    assert.equal(result.rowCount, 1);
  } finally {
    await db.end();
  }
}

try {
  const context = await browser.newContext({ baseURL: baseURL.href });
  const page = await context.newPage();
  await page.goto('/companies');
  await switcher(page, '默认工作区').click();
  assert.equal(await page.getByRole('menuitemradio', { name: '空演示工作区' }).count(), 0);
  await page.getByRole('menuitem', { name: '新建工作区' }).click();
  const create = page.getByRole('dialog', { name: '新建工作区' });
  await create.getByLabel(/工作区名称/).fill(workspaceName);
  const [created] = await Promise.all([
    page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/workspaces' && response.request().method() === 'POST',
    ),
    create.getByRole('button', { name: '创建并进入' }).click(),
  ]);
  assert.equal(created.status(), 201);
  const workspaces = await context.request.get('/api/workspaces');
  assert.equal(workspaces.status(), 200);
  const { id } = (await workspaces.json()).find(({ name }) => name === workspaceName);
  assert.notEqual(id, fixtureB);
  await switcher(page, workspaceName).waitFor();
  await page.getByText('还没有公司', { exact: true }).waitFor();
  assert.equal((await list(context, id)).total, 0);

  await beginCompany(page, markerName);
  await page.getByText(markerName, { exact: true }).waitFor();
  assert.equal((await list(context, defaultId, markerName)).total, 0);
  const justCreated = (await list(context, id, markerName)).items[0];
  await page.reload();
  await switcher(page, workspaceName).waitFor();
  await page.getByText(markerName, { exact: true }).waitFor();

  await page.goto(`/dashboard?record=${justCreated.id}`);
  await switcher(page, workspaceName).click();
  await page.getByRole('menuitemradio', { name: '默认工作区', exact: true }).click();
  await switcher(page, '默认工作区').waitFor();
  assert.equal(new URL(page.url()).searchParams.has('record'), false);
  await page.goto(`/companies?record=${justCreated.id}`);
  await page.getByText('公司不存在', { exact: true }).waitFor();
  await page.goto('/companies');

  let signalCommitted;
  let releaseResponse;
  const committed = new Promise((resolve) => { signalCommitted = resolve; });
  const hold = new Promise((resolve) => { releaseResponse = resolve; });
  await page.route('**/api/companies', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    signalCommitted({ status: response.status(), workspaceId: route.request().headers()['x-workspace-id'] });
    await hold;
    await route.fulfill({ response }).catch(() => {});
  });
  try {
    const dialog = await beginCompany(page, delayedName);
    assert.deepEqual(await committed, { status: 201, workspaceId: defaultId });
    await dialog.getByRole('button', { name: '取消' }).click();
    await switcher(page, '默认工作区').click();
    await page.getByRole('menuitemradio', { name: workspaceName, exact: true }).click();
    await switcher(page, workspaceName).waitFor();
    assert.equal((await list(context, id, delayedName)).total, 0);
    assert.equal((await list(context, defaultId, delayedName)).total, 1);
  } finally {
    releaseResponse();
  }

  await revokeFixture(id);
  await page.reload();
  await switcher(page, '默认工作区').waitFor();
  assert.equal(await page.evaluate((key) => window.sessionStorage.getItem(key), `orbit-workspace:${actor}`), defaultId);

  const secondActor = await browser.newContext({
    baseURL: baseURL.href,
    extraHTTPHeaders: { 'X-Debug-Profile-Id': actorB },
  });
  const otherPage = await secondActor.newPage();
  await otherPage.goto(`/companies?workspace=${id}&record=${justCreated.id}`);
  await switcher(otherPage, '默认工作区').click();
  assert.equal(new URL(otherPage.url()).search, '');
  assert.equal(await otherPage.getByRole('menuitem', { name: '新建工作区' }).count(), 0);
  await otherPage.getByRole('menuitemradio', { name: '空演示工作区', exact: true }).click();
  await switcher(otherPage, '空演示工作区').waitFor();
  assert.equal(await otherPage.evaluate((key) => window.sessionStorage.getItem(key), `orbit-workspace:${actorB}`), fixtureB);
  console.log('工作区验收通过：新建、回退、旧链接、刷新、在途写入、二人身份与空演示工作区。');
} finally {
  await browser.close();
}
