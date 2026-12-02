#!/usr/bin/env node
// 使用已迁移和播种的本地库，工作区与记录是本次新建的随机夹具。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseURL.hostname));
const mark = randomUUID().slice(0, 8);
const workspaceName = `工作区时间验收 ${mark}`;
const member = { 'X-Debug-Profile-Id': '00000000-0000-4000-8000-0000000000c1' };

async function request(status, path, { value, method = value ? 'POST' : 'GET', workspace, headers } = {}) {
  const response = await fetch(new URL(`/api${path}`, baseURL), {
    method,
    headers: {
      ...(value ? { 'Content-Type': 'application/json' } : {}),
      ...(workspace ? { 'X-Workspace-Id': workspace } : {}),
      ...headers,
    },
    body: value ? JSON.stringify(value) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${result.error ?? ''}`);
  return result;
}

const { id: workspace, timeZone } = await request(201, '/workspaces', { value: { name: workspaceName } });
assert.equal(timeZone, 'Asia/Shanghai');
const get = (path) => request(200, path, { workspace });
const post = (path, value) => request(201, path, { workspace, value });
const changeZone = (status, zone, headers) => request(status, '/workspaces/time-zone', {
  method: 'PATCH', workspace, value: { timeZone: zone }, headers,
});
const invitee = await request(200, '/me', { headers: member });
const { token } = await post('/workspace-invitations', { email: invitee.email });
await request(200, '/workspace-invitations/accept', { headers: member, value: { token } });
await changeZone(403, 'UTC', member);
await changeZone(400, 'Mars/Olympus');

const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const page = await browser.newPage({ baseURL: baseURL.href, timezoneId: 'Pacific/Pago_Pago' });
  await page.goto(`/dashboard?workspace=${workspace}`);
  await page.getByRole('button', { name: `Orbit CRM ${workspaceName}，选择工作区`, exact: true }).click();
  await page.getByRole('menuitem', { name: '业务时区' }).click();
  const settings = page.getByRole('dialog', { name: '工作区业务时区' });
  await settings.getByLabel('业务时区').fill('Pacific/Kiritimati');
  await settings.getByRole('button', { name: '保存时区' }).click();
  await settings.waitFor({ state: 'hidden' });

  const first = await get('/dashboard');
  assert.equal(first.timeZone, 'Pacific/Kiritimati');
  const today = first.businessDate;
  const midnight = new Date(`${today}T00:00:00+14:00`).getTime();
  const shiftDate = (days) => new Date(`${today}T12:00:00Z`).getTime() + days * 86_400_000;
  const yesterday = new Date(shiftDate(-1)).toISOString().slice(0, 10);
  const tomorrow = new Date(shiftDate(1)).toISOString().slice(0, 10);

  const date = await post('/tasks', { title: '按日期今日到期', dueAt: today });
  await post('/tasks', { title: '按日期昨天到期', dueAt: yesterday });
  await post('/tasks', { title: '按日期明天到期', dueAt: tomorrow });
  await post('/tasks', { title: '恰在午夜', dueAt: new Date(midnight).toISOString() });
  await post('/tasks', { title: '午夜前一毫秒', dueAt: new Date(midnight - 1).toISOString() });
  await post('/tasks', { title: '未定日期' });
  const done = await post('/tasks', { title: '已完成的旧任务', dueAt: yesterday });
  await request(200, `/tasks/${done.id}`, { workspace, method: 'PATCH', value: { status: 'done' } });

  const [todayTasks, overdueTasks, stats] = await Promise.all([
    get('/tasks?status=open&due=today'),
    get('/tasks?status=open&due=overdue'),
    get('/dashboard?dayStart=1999-01-01T00%3A00%3A00Z'),
  ]);
  assert.equal(stats.businessDate, todayTasks.businessDate);
  assert.equal(stats.businessDate, today);
  assert.deepEqual(todayTasks.items.map(({ title }) => title).sort(), ['恰在午夜', '按日期今日到期'].sort());
  assert.deepEqual(overdueTasks.items.map(({ title }) => title).sort(), ['午夜前一毫秒', '按日期昨天到期'].sort());
  assert.equal(stats.todayTasks, todayTasks.total);
  assert.equal(stats.overdueTasks, overdueTasks.total);

  const company = await post('/companies', { name: `潮汐公司 ${mark}` });
  const draft = await post('/contracts', { name: `同日合同 ${mark}`, number: mark, companyId: company.id,
    startsOn: today, endsOn: today, annualFee: '100.00', scope: '业务日验证' });
  const contractPath = `/contracts/${draft.id}`;
  await page.goto(`/contracts?record=${draft.id}`);
  await page.locator('[data-slot=sheet-content]').getByRole('button', { name: '登记签署' }).click();
  const signing = page.getByRole('dialog', { name: '登记签署' });
  assert.equal(await signing.getByLabel(/签署日期/).inputValue(), today);
  await signing.getByLabel(/签署凭据/).fill('业务日登记凭证');
  await signing.getByRole('button', { name: '确认签署' }).click();
  await signing.waitFor({ state: 'hidden' });
  const active = await get(contractPath);
  assert.equal(active.today, today);
  assert.equal(active.signedOn, today);
  assert.equal(active.status, 'active');

  const second = await browser.newPage({ baseURL: baseURL.href, timezoneId: 'Asia/Tokyo', extraHTTPHeaders: member });
  for (const client of [page, second]) {
    await client.goto(`/dashboard?workspace=${workspace}`);
    await client.getByRole('button', { name: /今日到期任务\s+2 个/ }).click();
    await client.waitForURL(/\/tasks\?due=today/);
    await client.getByText('恰在午夜', { exact: true }).waitFor();
    assert.equal(await client.getByText('午夜前一毫秒', { exact: true }).count(), 0);
    await client.getByRole('button', { name: /截止日，任务截止日期/ }).click();
    await client.getByRole('button', { name: '今天', exact: true }).click();
    await client.getByRole('button', { name: new RegExp(today) }).first().waitFor();
  }

  await changeZone(200, 'Pacific/Pago_Pago');
  const after = await get('/tasks?status=open');
  assert.ok(after.businessDate < today);
  assert.equal(after.items.find(({ id }) => id === date.id).dueDate, today);
  assert.equal((await get(contractPath)).status, 'scheduled');
  assert.equal((await get(`${contractPath}/lifecycle`)).today, after.businessDate);
} finally {
  await browser.close();
}
console.log('工作区业务日验收通过：时区设置、同日到期、午夜边界、两身份与客户端时区、合同默认签日和状态。');
