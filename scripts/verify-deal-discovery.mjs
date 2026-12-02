#!/usr/bin/env node
// 使用已迁移且播种的本地演示库；每次写入独立的虚构公司、联系人和商机。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseURL.hostname), '需要本地验收实例');
const marker = randomUUID().slice(0, 8);
const memberId = '00000000-0000-4000-8000-0000000000c1';
const member = { 'X-Debug-Profile-Id': memberId };
const workspaceB = { ...member, 'X-Workspace-Id': '00000000-0000-4000-8000-0000000000b1' };

async function request(status, path, { method = 'GET', value, headers } = {}) {
  const response = await fetch(new URL(`/api${path}`, baseURL), {
    method,
    headers: { ...headers, ...(value ? { 'Content-Type': 'application/json' } : {}) },
    body: value ? JSON.stringify(value) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(body)}`);
  return body;
}

const post = (status, path, value, headers) => request(status, path, { method: 'POST', value, headers });
const patch = (status, path, value, headers) => request(status, path, { method: 'PATCH', value, headers });

const company = await post(201, '/companies', { name: `海岳发现验收 ${marker}` });
const person = await post(201, '/people', { firstName: `林工 ${marker}`, companyId: company.id });
const other = await post(201, '/people', { firstName: `另一工作区 ${marker}` }, workspaceB);
const lead = await post(201, '/leads', {
  title: `客户试点 ${marker}`, channel: '现场纪要', sourceReference: marker,
  sourceExcerpt: '苏州项目希望先试点，无锡还没批准。',
});
await post(200, `/leads/${lead.id}/claim`);
const first = await post(201, `/leads/${lead.id}/convert`, {
  name: `苏州 ${marker}`, company: { id: company.id }, contact: { id: person.id },
});
const stages = await request(200, '/pipeline-stages');
const stage = stages.find((item) => !item.isWon && !item.isLost);
const won = stages.find((item) => item.isWon);
const second = await post(201, '/opportunities', { name: `无锡 ${marker}`, companyId: company.id, stageId: stage.id });
const waived = await post(201, '/opportunities', { name: `免试点 ${marker}`, companyId: company.id, stageId: stage.id });
const firstPath = `/opportunities/${first.opportunityId}/discovery`;
const secondPath = `/opportunities/${second.id}/discovery`;

await post(200, `${firstPath}/roles`, { personId: person.id, role: 'decision_maker' });
const duplicate = await post(200, `${firstPath}/roles`, { personId: person.id, role: 'decision_maker' });
assert.equal(duplicate.changed, false);
await post(200, `${secondPath}/roles`, { personId: person.id, role: 'advisor' });
await post(404, `${secondPath}/roles`, { personId: other.id, role: 'advisor' });
await request(404, firstPath, { headers: workspaceB });

await patch(400, firstPath, { revision: 0, requirement: '错缺出处', pilotMode: 'undecided' });
await patch(403, secondPath, { revision: 0, pilotMode: 'exception', pilotReason: '已有前次验证' }, member);
await patch(200, secondPath, { revision: 0, pilotMode: 'exception', pilotReason: '已有前次验证' });
await patch(200, `/opportunities/${waived.id}/discovery`, { revision: 0, pilotMode: 'waived', pilotReason: '同方案正在该客户另一厂运行' });
const original = '  希望七月能排一期试点，预算还没有确认。  ';
const evidence = {
  revision: 0, requirement: '扫描工单', sourceReference: '客户试点纪要', sourceExcerpt: original,
  nextDecision: '由总部决定试点预算', nextDecisionOn: '2027-06-01', pilotMode: 'required',
  pilotScope: '苏州一厂', pilotCriteria: '误报率低于 1%', pilotResult: 'pending',
};
await patch(200, firstPath, evidence);
await patch(409, firstPath, evidence);
const rejectWin = await patch(409, `/opportunities/${first.opportunityId}/move`, { stageId: won.id });
assert.match(rejectWin.error, /试点通过结论.*管理员/);
assert.equal((await request(200, `/opportunities/${first.opportunityId}`)).stageId, stage.id);
await patch(200, `/opportunities/${second.id}/move`, { stageId: won.id });
await patch(200, `/opportunities/${waived.id}/move`, { stageId: won.id });
await patch(403, firstPath, { ...evidence, revision: 1 }, member);
await post(200, `/leads/${lead.id}/transfer`, { ownerId: memberId });
const received = await request(200, firstPath, { headers: member });
assert.equal(received.canEdit, true);
assert.equal(received.discovery.sourceExcerpt, original);
assert.equal(received.discovery.nextDecision, evidence.nextDecision);
assert.deepEqual(received.roleAssignments.map(({ role }) => role), ['decision_maker']);
const otherDeal = await request(200, secondPath);
assert.deepEqual(otherDeal.roleAssignments.map(({ role }) => role), ['advisor']);
assert.equal(otherDeal.roleAssignments[0].personId, received.roleAssignments[0].personId);
assert.equal(otherDeal.pilotApprovedBy, 'Dev User');

const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const page = await browser.newPage({ baseURL: baseURL.href, viewport: { width: 390, height: 900 }, extraHTTPHeaders: member });
  await page.goto(`/deals?record=${first.opportunityId}`);
  const sheet = page.locator('[data-slot=sheet-content]');
  await sheet.getByText(evidence.nextDecision, { exact: false }).waitFor();
  await sheet.getByRole('link', { name: '查看采购角色与试点' }).click();
  await page.getByRole('heading', { name: '需求发现与试点' }).waitFor();
  await page.getByText('最终决策人', { exact: true }).first().waitFor();
  assert.match(await page.getByLabel('客户原话').inputValue(), /预算还没有确认/);
  await page.getByLabel('试点结论').selectOption('passed');
  const [saved] = await Promise.all([
    page.waitForResponse((response) =>
      new URL(response.url()).pathname === `/api${firstPath}` && response.request().method() === 'PATCH',
    ),
    page.getByRole('button', { name: '保存需求与试点' }).click(),
  ]);
  assert.equal(saved.status(), 200);
  assert.equal((await request(200, firstPath)).discovery.pilotResult, 'passed');
  const wonDeal = await patch(200, `/opportunities/${first.opportunityId}/move`, { stageId: won.id }, member);
  assert.equal(wonDeal.stageId, won.id);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
} finally {
  await browser.close();
}
console.log('商机发现验收通过：同一联系人分商机角色、来源证据、下一决策、权限移交和网页试点结论。');
