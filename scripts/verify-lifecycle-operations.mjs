#!/usr/bin/env node
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const baseUrl = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseUrl.hostname), '需要本地验收实例');
const { companyId, contractId } = JSON.parse(await readFile(process.env.LIFECYCLE_FIXTURE_PATH, 'utf8'));
assert.ok(companyId && contractId, '使用 verify-lifecycle.mjs 输出的同一客户');
const owner = { 'X-Workspace-Id': '00000000-0000-4000-8000-0000000000aa' };
const memberId = randomUUID();
const member = { ...owner, 'X-Debug-Role': 'member', 'X-Debug-Profile-Id': memberId };
const marker = randomUUID();
async function request(path, status = 200, body, headers = owner) {
  const result = await fetch(new URL(`/api${path}`, baseUrl), {
    method: body ? 'POST' : 'GET', headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
  });
  const response = await result.text();
  assert.equal(result.status, status, `${path} (${result.status}): ${response}`);
  return JSON.parse(response);
}

const lifecycle = `/contracts/${contractId}/lifecycle`;
const operations = `${lifecycle}/operations`;
const { today } = await request(operations);
await request('/companies', 200, undefined, member);
const other = await request('/workspaces', 201, { name: `信号隔离 ${marker}` });
const isolated = { 'X-Workspace-Id': other.id };
await request(operations, 404, undefined, isolated);

const update = {
  action: 'scope_change', reference: `客户邮件 ${marker}`, occurredOn: today,
  site: '无锡工厂', requestedScope: '为无锡厂增加独立许可与上线培训', evidence: '客户授权邮件 WX-1',
};
const contractBefore = await request(`/contracts/${contractId}`);
await request(operations, 403, update, member);
const change = await request(operations, 200, update);
assert.deepEqual(await request(operations, 200, update), change);
await request(operations, 409, { ...update, requestedScope: '变更后不应覆盖旧记录' });
const sales = (await request(`${lifecycle}/sales`)).sales;
const expansion = sales.find(({ kind }) => kind === 'expansion');
assert.ok(expansion);
await request(operations, 400, { action: 'link_expansion', changeId: change.id, saleId: sales.find(({ kind }) => kind === 'renewal').id });
await request(operations, 200, { action: 'link_expansion', changeId: change.id, saleId: expansion.id });
const link = (await request(operations)).scopeChanges.find(({ id }) => id === change.id);
assert.equal(link.expansionOpportunityId, expansion.opportunityId);
assert.equal((await request(`/contracts/${contractId}`)).scope, contractBefore.scope);
assert.equal((await request(`/contracts/${contractId}`)).revision, contractBefore.revision);

const observation = {
  action: 'record_signal', sourceType: 'fixture', sourceName: `苏州厂本地测试报表 ${marker}`,
  sourceRecord: '苏州-基线', observedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  activeLines: 6, evidence: '本地验收样本：日活产线 6 条',
};
await request(operations, 403, observation, member);
await request(operations, 200, observation);
const current = {
  ...observation, sourceRecord: '苏州-最近', observedAt: new Date(Date.now() - 3600000).toISOString().replace(/\.\d{3}Z$/, '.123Z'), activeLines: 2,
  evidence: '样本显示最近 2 条活跃产线',
};
const overlap = await Promise.all([request(operations, 200, current), request(operations, 200, current)]);
assert.deepEqual(overlap[0], overlap[1]);
await request(operations, 409, { ...current, activeLines: 3 });
const stale = {
  ...observation, sourceName: `断流样本 ${marker}`, sourceRecord: '最后有效采样',
  observedAt: new Date(Date.now() - 8 * 86400000).toISOString(), activeLines: 5,
};
await request(operations, 200, stale);
let operationsDetail = await request(operations);
const decline = operationsDetail.measurements.find(({ latest }) => latest.id === overlap[0].id);
assert.equal(decline.state, 'decline');
assert.equal(decline.previous.activeLines, 6);
assert.equal(decline.latest.activeLines, 2);
assert.equal(operationsDetail.measurements.find(({ latest }) => latest.sourceName === stale.sourceName).state, 'stale');
await request(operations, 409, {
  action: 'plan_followup', signalId: decline.latest.id, kind: 'stale', ownerId: memberId,
  cause: '状态类型不符合事实', nextStep: '复核', reviewOn: today,
});
const followup = {
  action: 'plan_followup', signalId: decline.latest.id, kind: 'decline', ownerId: memberId,
  cause: '停产检修导致活跃产线减少', nextStep: '复产后核对活跃产线', reviewOn: today,
};
const risk = await request(operations, 200, followup);
assert.deepEqual(await request(operations, 200, followup), risk);
const review = {
  action: 'complete_followup', riskId: risk.id, reviewedOn: today,
  outcome: '生产已恢复，客户复核 6 条产线', evidence: '客户检修完成和复产工单 SZ-6',
};
await request(operations, 200, review, member);
assert.deepEqual(await request(operations, 200, review, member), risk);
operationsDetail = await request(operations);
assert.equal(operationsDetail.risks.filter(({ id }) => id === risk.id).length, 1);
const reviewed = operationsDetail.risks.find(({ id }) => id === risk.id);
assert.equal(reviewed.owner.id, memberId);
assert.equal(reviewed.review.outcome, review.outcome);
assert.equal(reviewed.signal.sourceRecord, current.sourceRecord);

const company = await request('/companies', 201, { name: `到期补跑 ${marker}` });
const farAway = new Date(Date.now() + 160 * 86400000).toISOString().slice(0, 10);
const draft = {
  companyId: company.id, number: `BT-${marker}`, name: '已错过续约窗口原合同',
  startsOn: '2024-01-01', endsOn: '2024-12-31', annualFee: '120000', scope: '已签范围',
};
const expired = await request('/contracts', 201, draft);
const future = await request('/contracts', 201, { ...draft, number: `BA-${marker}`, endsOn: farAway });
for (const item of [expired, future]) {
  await request(`/contracts/${item.id}/sign`, 200, { revision: item.revision, signedOn: '2024-01-01', signingEvidence: '到期补跑对照签署档案' });
}
const query = `/contracts?companyId=${company.id}&renewalDue=1`;
assert.deepEqual((await request(query)).items.map(({ id }) => id), [expired.id]);
const batch = '/contracts/renewal-due/run';
await request(batch, 403, { companyId: company.id }, member);
assert.deepEqual((await request(batch, 200, { companyId: company.id }, isolated)).results, []);
const copies = await Promise.all([
  request(batch, 200, { companyId: company.id }), request(batch, 200, { companyId: company.id }),
]);
const contractIds = copies.flatMap(({ results }) => results.map((item) => item.contractId));
assert.deepEqual([...new Set(contractIds)], [expired.id]);
assert.equal((await request(batch, 200, { companyId: company.id })).results.length, 0);
assert.equal((await request(query)).total, 0);
assert.equal((await request(`/contracts/${expired.id}/lifecycle/sales`)).sales.length, 1);
assert.equal((await request(`/contracts/${future.id}/lifecycle/sales`)).sales.length, 0);
console.log(JSON.stringify({
  scopeChange: 'passed', signalReplay: 'passed', decline: '6→2', stale: 'passed',
  followup: 'passed', catchup: 'one renewal after replay', contractId, companyId,
}));
