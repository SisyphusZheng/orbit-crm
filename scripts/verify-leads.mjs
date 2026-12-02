#!/usr/bin/env node
// 使用已迁移且已播种的专用本地库。脚本写入随机标记的虚构数据。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseURL.hostname), '需要本地验收实例');
const defaultId = '00000000-0000-4000-8000-0000000000aa';
const workspaceB = '00000000-0000-4000-8000-0000000000b1';
const memberB = '00000000-0000-4000-8000-0000000000c1';
const owner = { 'X-Workspace-Id': defaultId };
const secondMember = { ...owner, 'X-Debug-Profile-Id': memberB };
const otherWorkspace = { ...secondMember, 'X-Workspace-Id': workspaceB };
const marker = randomUUID();

async function request(path, method = 'GET', payload, headers = owner) {
  const response = await fetch(new URL(`/api${path}`, baseURL), {
    method,
    headers: { ...headers, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: await response.json() };
}

async function expectRequest(status, path, method, payload, headers) {
  const response = await request(path, method, payload, headers);
  assert.equal(response.status, status, `${method ?? 'GET'} ${path}: ${JSON.stringify(response.body)}`);
  return response.body;
}

const company = await expectRequest(201, '/companies', 'POST', { name: `海岳制造 ${marker}` });
const another = await expectRequest(201, '/companies', 'POST', { name: `其他客户 ${marker}` });
const person = await expectRequest(201, '/people', 'POST', { firstName: '吴工', companyId: company.id });
const wrongPerson = await expectRequest(201, '/people', 'POST', { firstName: '陈工', companyId: another.id });
const remoteCompany = await expectRequest(201, '/companies', 'POST', { name: `隔离客户 ${marker}` }, otherWorkspace);
const remotePerson = await expectRequest(201, '/people', 'POST', { firstName: '顾工', companyId: remoteCompany.id }, otherWorkspace);
const draft = {
  title: `苏州工厂软件试点 ${marker}`,
  channel: '工业展',
  sourceReference: `名录第 ${marker} 行`,
  sourceExcerpt: '  客户原话：苏州厂可以先试点。\n\n    总部批准还未确认。  ',
  companyName: company.name,
  contactName: person.firstName,
};

const received = await Promise.all([
  request('/leads', 'POST', draft),
  request('/leads', 'POST', { ...draft, title: `并发提交 ${marker}` }),
]);
assert.deepEqual(received.map(({ status }) => status).sort(), [200, 201]);
assert.equal(received[0].body.id, received[1].body.id);
const { id } = received[0].body;
const record = `/leads/${id}`;
const replay = await expectRequest(200, '/leads', 'POST', { ...draft, sourceExcerpt: '这段不同的原话不应覆盖原记录。' });
assert.equal(replay.id, id);
assert.equal(replay.sourceChanged, true);
const list = await expectRequest(200, `/leads?search=${marker}&sortBy=title`);
assert.deepEqual(list.items.map((item) => item.id), [id]);
assert.equal(list.items[0].sourceExcerpt, undefined);
const isolated = await expectRequest(200, `/leads?search=${marker}`, 'GET', undefined, otherWorkspace);
assert.equal(isolated.total, 0);
await expectRequest(404, record, 'GET', undefined, otherWorkspace);

await expectRequest(200, `${record}/claim`, 'POST', undefined, secondMember);
await expectRequest(200, `${record}/claim`, 'POST', undefined, secondMember);
await expectRequest(409, `${record}/claim`, 'POST');
const selected = { name: draft.title, company: { id: company.id }, contact: { id: person.id } };
await expectRequest(404, `${record}/convert`, 'POST', { ...selected, company: { id: remoteCompany.id } }, secondMember);
await expectRequest(404, `${record}/convert`, 'POST', { ...selected, contact: { id: remotePerson.id } }, secondMember);
await expectRequest(400, `${record}/convert`, 'POST', { ...selected, contact: { id: wrongPerson.id } }, secondMember);
const conversion = await Promise.all([
  request(`${record}/convert`, 'POST', selected, secondMember),
  request(`${record}/convert`, 'POST', selected, { ...owner, 'X-Debug-Role': 'admin' }),
]);
assert.deepEqual(conversion.map(({ status }) => status).sort(), [200, 201]);
const { opportunityId } = conversion[0].body;
assert.ok(opportunityId);
assert.equal(conversion[1].body.opportunityId, opportunityId);
const matchingDeals = await expectRequest(200, `/opportunities?search=${marker}`);
assert.deepEqual(matchingDeals.items.map((item) => item.id), [opportunityId]);

const deal = await expectRequest(200, `/opportunities/${opportunityId}`);
assert.equal(deal.companyId, company.id);
assert.equal(deal.contactId, person.id);
assert.equal(deal.owner.id, memberB);
assert.equal(deal.sourceLead.id, id);
assert.equal((await expectRequest(200, record)).sourceExcerpt, draft.sourceExcerpt);
await expectRequest(409, `/opportunities/${opportunityId}`, 'DELETE');
await expectRequest(404, `${record}/transfer`, 'POST', { ownerId: randomUUID() }, secondMember);
await expectRequest(200, `${record}/transfer`, 'POST', { ownerId: '00000000-0000-0000-0000-000000000000' }, secondMember);
assert.equal((await expectRequest(200, `/opportunities/${opportunityId}`)).owner.email, 'dev@local.crm');
await expectRequest(403, `${record}/transfer`, 'POST', { ownerId: memberB }, secondMember);

const createSummary = await expectRequest(201, '/leads', 'POST', { ...draft, sourceReference: `新公司 ${marker}` });
await expectRequest(200, `/leads/${createSummary.id}/claim`, 'POST');
const label = `新客户 ${marker}`;
const minted = await expectRequest(201, `/leads/${createSummary.id}/convert`, 'POST', {
  name: label, company: { name: label }, contact: { firstName: '孟工', email: 'example@example.invalid' },
});
const newDeal = await expectRequest(200, `/opportunities/${minted.opportunityId}`);
assert.equal(newDeal.company.name, label);
assert.equal(newDeal.contact.firstName, '孟工');
assert.equal(newDeal.contact.companyId, newDeal.company.id);
console.log('线索验收通过：来源去重、双工作区、原句保留、归属校验、负责人和管理员并发转化及二人移交。');

const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const first = await browser.newContext({ baseURL: baseURL.href, viewport: { width: 390, height: 900 } });
  const page = await first.newPage();
  await page.goto('/leads');
  const title = `网页转化 ${marker}`;
  await page.getByRole('button', { name: '登记线索', exact: true }).first().click();
  const intake = page.getByRole('dialog', { name: '登记线索' });
  await intake.getByLabel(/线索名称/).fill(title);
  await intake.getByLabel(/来源渠道/).fill('展会');
  await intake.getByLabel(/来源记录号/).fill(`网页 ${marker}`);
  await intake.getByLabel(/客户公司名称/).fill(company.name);
  await intake.getByLabel(/联系人名称/).fill(person.firstName);
  await intake.getByLabel(/客户原话/).fill(draft.sourceExcerpt);
  await intake.getByRole('button', { name: '登记线索' }).click();
  await page.waitForURL(/\/leads\?record=/);
  const detailUrl = page.url();
  const sheet = page.locator('[data-slot=sheet-content]');
  await sheet.getByRole('button', { name: '关闭', exact: true }).click();
  await page.waitForURL(/\/leads$/);
  await page.getByRole('button', { name: '登记线索', exact: true }).first().click();
  await intake.getByLabel(/线索名称/).fill(title);
  await intake.getByLabel(/来源渠道/).fill('展会');
  await intake.getByLabel(/来源记录号/).fill(`网页 ${marker}`);
  await intake.getByLabel(/客户原话/).fill('重复来源会保留原文。');
  await intake.getByRole('button', { name: '登记线索' }).click();
  await page.getByText('该来源已登记，保留原先的客户原话。', { exact: true }).waitFor();
  await page.waitForURL(detailUrl);
  await sheet.getByText(/苏州厂可以先试点/).waitFor();
  await sheet.getByRole('button', { name: '认领线索' }).click();
  await sheet.getByText('Dev User', { exact: true }).waitFor();
  await sheet.getByRole('button', { name: '移交线索' }).click();
  const handover = page.getByRole('dialog', { name: '移交线索' });
  await handover.getByLabel(/新负责人/).selectOption(memberB);
  await handover.getByRole('button', { name: '确认移交' }).click();
  await handover.waitFor({ state: 'hidden' });

  const second = await browser.newContext({
    baseURL: baseURL.href, viewport: { width: 390, height: 900 },
    extraHTTPHeaders: { 'X-Debug-Profile-Id': memberB },
  });
  const next = await second.newPage();
  await next.goto(detailUrl);
  const nextSheet = next.locator('[data-slot=sheet-content]');
  await nextSheet.getByText(/苏州厂可以先试点/).waitFor();
  await nextSheet.getByRole('button', { name: '转化为商机' }).click();
  const dialog = next.getByRole('dialog', { name: '转化为商机' });
  await dialog.getByRole('combobox', { name: '客户公司' }).selectOption(company.id);
  await dialog.getByRole('combobox', { name: '客户联系人' }).selectOption(person.id);
  await dialog.getByRole('button', { name: '确认转化' }).click();
  await nextSheet.getByRole('button', { name: title, exact: true }).click();
  await next.waitForURL(/\/deals\?record=/);
  await next.locator('[data-slot=sheet-content]').getByRole('link', { name: title, exact: true }).waitFor();
  assert.equal(await next.evaluate(() => document.documentElement.scrollWidth), 390);
  console.log('390px 网页线索验收通过：登记、认领、移交、复用公司联系人转化及商机来源追溯。');
} finally {
  await browser.close();
}
