#!/usr/bin/env node
// 在已迁移并播种的本地库演练成员接力；离职仅发生在本次创建的工作区。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseURL.hostname), '需要本地验收实例');
const ownerId = '00000000-0000-0000-0000-000000000000';
const departingId = '00000000-0000-4000-8000-0000000000c1';
const otherWorkspaceId = '00000000-0000-4000-8000-0000000000b1';
const departing = { 'X-Debug-Profile-Id': departingId };
const mark = randomUUID().slice(0, 8);
const workspaceName = `成员接力验收 ${mark}`;

async function request(status, path, { value, method = value ? 'POST' : 'GET', headers } = {}) {
  const response = await fetch(new URL(`/api${path}`, baseURL), {
    method,
    headers: { ...headers, ...(value ? { 'Content-Type': 'application/json' } : {}) },
    body: value ? JSON.stringify(value) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify({ error: body.error })}`);
  return body;
}

const { email } = await request(200, '/me', { headers: departing });
const { id } = await request(201, '/workspaces', { value: { name: workspaceName } });
const scope = { 'X-Workspace-Id': id };
const departingScope = { ...scope, ...departing };
const otherScope = { ...departing, 'X-Workspace-Id': otherWorkspaceId };
const invitePath = '/workspace-invitations';
const offboardPath = '/workspaces/members/offboard';
const { token: usedToken } = await request(201, invitePath, { headers: scope, value: { email } });
await request(200, `${invitePath}/accept`, { headers: departing, value: { token: usedToken } });
const { token: olderUnusedToken } = await request(201, invitePath, { headers: scope, value: { email } });

async function lead(label, headers = departingScope) {
  const result = await request(201, '/leads', { headers, value: {
    title: `${label} ${mark}`, channel: '演练', sourceReference: `${label}-${mark}`, sourceExcerpt: '客户原话保留。',
  } });
  await request(200, `/leads/${result.id}/claim`, { headers, method: 'POST' });
  return result.id;
}

const openLead = await lead('尚未转化');
const convertedLead = await lead('进行中商机');
const closedLead = await lead('已关闭商机');
const foreignLead = await lead('其他工作区', otherScope);
const company = await request(201, '/companies', { headers: departingScope, value: { name: `交接客户 ${mark}` } });
const convert = (leadId, label) => request(201, `/leads/${leadId}/convert`, {
  headers: departingScope, value: { name: `${label} ${mark}`, company: { id: company.id } },
});
const { opportunityId: activeDeal } = await convert(convertedLead, '进行中商机');
const { opportunityId: finishedDeal } = await convert(closedLead, '已关闭商机');
const stages = await request(200, '/pipeline-stages', { headers: departingScope });
const won = stages.find((stage) => stage.isWon);
await request(200, `/opportunities/${finishedDeal}/move`, {
  method: 'PATCH', headers: departingScope, value: { stageId: won.id },
});

const contract = await request(201, '/contracts', { headers: departingScope, value: {
  number: mark, name: `旧签署记录 ${mark}`, companyId: company.id,
  annualFee: '1000.25', startsOn: '2020-01-01', endsOn: '2020-12-31', scope: '旧签署范围',
} });
await request(200, `/contracts/${contract.id}/sign`, {
  headers: { ...departingScope, 'X-Debug-Role': 'admin' },
  value: { revision: contract.revision, signedOn: '2020-01-01', signingEvidence: '历史归档编号' },
});

const selection = { departingId, replacementId: ownerId };
await request(403, offboardPath, { headers: departingScope, value: selection });
await request(400, offboardPath, { headers: scope, value: { departingId, replacementId: departingId } });
await request(404, offboardPath, { headers: scope, value: { departingId, replacementId: randomUUID() } });
assert.equal((await request(200, `/leads/${openLead}`, { headers: scope })).ownerId, departingId);

const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const page = await browser.newPage({ baseURL: baseURL.href, viewport: { width: 390, height: 900 } });
  await page.goto(`/dashboard?workspace=${id}`);
  await page.getByRole('button', { name: '打开工作区导航' }).click();
  await page.getByRole('button', { name: `Orbit CRM ${workspaceName}，选择工作区`, exact: true }).click();
  await page.getByRole('menuitem', { name: '成员管理' }).click();
  const dialog = page.getByRole('dialog', { name: '移交并停用成员' });
  await dialog.getByRole('combobox', { name: '离开的成员' }).selectOption(departingId);
  await dialog.getByRole('combobox', { name: '接手成员' }).selectOption(ownerId);
  const [done] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === `/api${offboardPath}`),
    dialog.getByRole('button', { name: '确认移交并停用' }).click(),
  ]);
  assert.equal(done.status(), 200);
  assert.deepEqual(await done.json(), { movedLeads: 2, movedOpportunities: 1 });
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
} finally {
  await browser.close();
}

const get = (path, headers = scope) => request(200, path, { headers });
const actors = await get('/workspaces/members');
assert.equal(actors.some((actor) => actor.id === departingId), false);
assert.equal((await get(`/leads/${openLead}`)).ownerId, ownerId);
assert.equal((await get(`/leads/${convertedLead}`)).ownerId, ownerId);
assert.equal((await get(`/opportunities/${activeDeal}`)).owner.id, ownerId);
assert.equal((await get(`/leads/${closedLead}`)).ownerId, departingId);
assert.equal((await get(`/opportunities/${finishedDeal}`)).owner.id, departingId);
assert.equal((await get(`/leads/${foreignLead}`, otherScope)).ownerId, departingId);
assert.equal((await get(`/contracts/${contract.id}`)).signedById, departingId);
const history = await get(`/activities?targetType=opportunity&targetId=${activeDeal}`);
assert.ok(history.some((activity) => activity.actorId === departingId));
assert.ok(history.some((activity) => activity.actorId === ownerId && activity.meta?.departingId === departingId));
await request(403, '/leads', { headers: departingScope });
await request(410, `${invitePath}/accept`, { headers: departing, value: { token: usedToken } });
await request(410, `${invitePath}/accept`, { headers: departing, value: { token: olderUnusedToken } });
const { token: newToken } = await request(201, invitePath, { headers: scope, value: { email } });
await request(200, `${invitePath}/accept`, { headers: departing, value: { token: newToken } });
assert.ok((await get('/workspaces/members')).some((actor) => actor.id === departingId));
assert.equal((await get(`/opportunities/${activeDeal}`)).owner.id, ownerId);
console.log('成员接力验收通过：移动端入口、原子移交、保留活动与签署、跨区独立、新旧邀请规则。');
