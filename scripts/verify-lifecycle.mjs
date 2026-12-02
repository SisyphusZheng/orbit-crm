#!/usr/bin/env node
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const baseUrl = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseUrl.hostname), '需要本地验收实例');
const mark = randomUUID();
const owner = { 'X-Workspace-Id': '00000000-0000-4000-8000-0000000000aa' };
const implementerId = randomUUID();
const implementer = { ...owner, 'X-Debug-Profile-Id': implementerId, 'X-Debug-Role': 'member' };
const salesOwner = { ...implementer, 'X-Debug-Profile-Id': randomUUID() };
const outsider = { ...implementer, 'X-Debug-Profile-Id': randomUUID() };

async function request(path, expected = 200, body, headers = owner, method = body ? 'POST' : 'GET') {
  const response = await fetch(new URL(`/api${path}`, baseUrl), {
    method,
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  const raw = await response.text();
  assert.ok((Array.isArray(expected) ? expected : [expected]).includes(response.status), `${method} ${path} (${response.status}): ${raw}`);
  return JSON.parse(raw);
}

await request('/ready');
await request('/companies', 200, undefined, implementer);
await request('/companies', 200, undefined, outsider);
await request('/companies', 200, undefined, salesOwner);
const workspace = await request('/workspaces', 201, { name: `双租户验收 ${mark}` });
const otherWorkspace = { 'X-Workspace-Id': workspace.id };
const company = await request('/companies', 201, { name: `海岳制造 ${mark}` });
const anotherCompany = await request('/companies', 201, { name: `另一客户 ${mark}` });
const contact = await request('/people', 201, { firstName: '晓丽', lastName: '张', companyId: company.id });
const anotherContact = await request('/people', 201, { firstName: '另一客户', companyId: anotherCompany.id });
const lead = await request('/leads', 201, {
  title: '苏州厂', channel: '展会', sourceReference: mark, sourceExcerpt: '苏州先落地，无锡另谈。',
}, salesOwner);
await request(`/leads/${lead.id}/claim`, 200, undefined, salesOwner, 'POST');
const conversion = await request(`/leads/${lead.id}/convert`, 201, {
  name: '苏州首单', company: { id: company.id }, contact: { id: contact.id },
}, salesOwner);
const draft = {
  name: `苏州合同 ${mark}`, number: `HY-${mark}`, companyId: company.id,
  opportunityId: conversion.opportunityId, scope: '苏州工厂两条线', annualFee: '120000', startsOn: '2024-01-01', endsOn: '2024-12-31',
};
const contract = await request('/contracts', 201, draft);
const contractPath = `/contracts/${contract.id}`;
const lifecycle = `${contractPath}/lifecycle`;
const submission = {
  action: 'submit', expectedVersion: 0, implementerId, acceptanceContactId: contact.id,
  site: '苏州工厂', includedScope: '两条生产线', excludedScope: '无锡工厂',
  plannedGoLiveOn: '2024-02-15', scheduleBasis: '合同附件 3', openQuestions: '确认员工账号',
};
await request(lifecycle, 409, submission);
await request(lifecycle, 404, undefined, otherWorkspace);
await request(`${contractPath}/sign`, 200, { revision: contract.revision, signedOn: '2024-01-01', signingEvidence: '已签 PDF 档案 A1' });
await request(lifecycle, 403, submission, implementer);
await request(lifecycle, 400, { ...submission, acceptanceContactId: anotherContact.id });
await request(lifecycle, 403, { ...submission, implementerId: randomUUID() });
assert.equal((await request(lifecycle, 200, undefined, salesOwner)).canSubmit, true);
assert.equal((await request(lifecycle, 200, undefined, outsider)).canSubmit, false);
const duplicateSubmissions = await Promise.all([
  request(lifecycle, 200, submission, salesOwner), request(lifecycle, 200, submission, salesOwner),
]);
assert.deepEqual(duplicateSubmissions, [{ version: 1 }, { version: 1 }]);
await request(lifecycle, 403, { action: 'accept', version: 1 }, outsider);
await request(lifecycle, 400, { action: 'return', version: 1, feedback: ' ' }, implementer);
await request(lifecycle, 200, { action: 'return', version: 1, feedback: '请补账号名单' }, implementer);
await request(lifecycle, 200, { ...submission, expectedVersion: 1, openQuestions: '客户已确认 20 名员工' });
await request(lifecycle, 409, { action: 'accept', version: 1 }, implementer);
const [accepted, acceptedAgain] = await Promise.all([
  request(lifecycle, 200, { action: 'accept', version: 2 }, implementer),
  request(lifecycle, 200, { action: 'accept', version: 2 }, implementer),
]);
assert.equal(accepted.projectId, acceptedAgain.projectId);
let detail = await request(lifecycle, 200, undefined, implementer);
assert.equal(detail.project.id, accepted.projectId);
assert.equal(detail.project.handoffVersion, 2);
assert.equal(detail.project.goLive, null);
assert.equal(detail.project.acceptance, null);
assert.equal(detail.versions.length, 2);
assert.equal(detail.versions[1].feedback, '请补账号名单');
assert.equal(detail.versions[1].input.openQuestions, '确认员工账号');
assert.equal(detail.versions[0].contractScope, draft.scope);
const acceptance = { action: 'customer_acceptance', on: '2024-02-20', evidence: '张晓丽答复确认的邮件 A3' };
await request(lifecycle, 400, acceptance, implementer);
const review = {
  action: 'value_review', on: '2024-03-01', result: '夜班巡检时间从 30 分钟降到 18 分钟',
  evidence: '客户回访纪要附 2 月巡检报表', nextStep: '次月验证夜班样本',
};
await request(lifecycle, 409, review);
const goLive = { action: 'go_live', on: '2024-02-15', evidence: '生产环境上线日志 A2' };
await request(lifecycle, 403, goLive, outsider);
await request(lifecycle, 200, goLive, implementer);
await request(lifecycle, 200, goLive, implementer);
detail = await request(lifecycle);
assert.equal(detail.project.goLive.on, goLive.on);
assert.equal(detail.project.acceptance, null);
await request(lifecycle, 400, { ...acceptance, on: '2024-02-14' }, implementer);
await request(lifecycle, 200, acceptance, implementer);
detail = await request(lifecycle);
assert.equal(detail.project.acceptance.on, acceptance.on);
assert.equal(detail.project.acceptance.evidence, acceptance.evidence);
assert.equal(detail.project.goLive.evidence, goLive.evidence);
assert.equal(detail.project.goLive.recordedBy.id, implementerId);
await request(lifecycle, 403, review, outsider);
await request(lifecycle, 200, review);
await request(lifecycle, 200, review);
detail = await request(lifecycle);
assert.equal(detail.project.valueReview.result, review.result);
assert.equal(detail.project.valueReview.evidence, review.evidence);
const sales = `${lifecycle}/sales`;
const account = `/contracts/company/${company.id}/commercial`;
const on = '2025-02-01';
await request(`${account}?asOf=${on}`, 404, undefined, otherWorkspace);
await request(sales, 403, { action: 'open_renewal' }, outsider);
const renewalDue = `/contracts?companyId=${company.id}&renewalDue=1`;
assert.deepEqual((await request(renewalDue)).items.map(({ id }) => id), [contract.id]);
const [renewal, repeated] = await Promise.all([
  request(sales, 200, { action: 'open_renewal' }, salesOwner),
  request(sales, 200, { action: 'open_renewal' }, salesOwner),
]);
assert.deepEqual(renewal, repeated);
assert.equal((await request(renewalDue)).total, 0);
const stages = await request('/pipeline-stages');
await request(`/opportunities/${renewal.opportunityId}`, 409, { stageId: stages.find((stage) => stage.isWon).id }, owner, 'PATCH');
const renewalDraft = {
  action: 'draft_sale', saleId: renewal.id, number: `HY-R-${mark}`, name: '苏州次年续约',
  annualFee: '99000', startsOn: '2025-01-01', endsOn: '2025-12-31', scope: '苏州厂减配为一条产线。',
};
await request(sales, 400, { ...renewalDraft, startsOn: '2025-01-02' }, salesOwner);
await request('/contracts', 409, { ...draft, number: renewalDraft.number, opportunityId: renewal.opportunityId });
const [renewalContract, duplicateDraft] = await Promise.all([
  request(sales, 200, renewalDraft, salesOwner), request(sales, 200, renewalDraft, salesOwner),
]);
assert.deepEqual(renewalContract, duplicateDraft);
const renewalPath = `/contracts/${renewalContract.contractId}`;
const firstRevision = (await request(renewalPath)).revision;
const signature = { signedOn: '2024-12-20', signingEvidence: '续约签署归档 B3' };
await request(`${renewalPath}/sign`, 409, { ...signature, revision: firstRevision });
await request(`${renewalPath}/approve-terms`, 403, { revision: firstRevision, evidence: '无审批权限' }, salesOwner);
await request(`${renewalPath}/approve-terms`, 200, { revision: firstRevision, evidence: '审批附件第一版 B1' });
await request(renewalPath, 409, { revision: firstRevision, opportunityId: null }, owner, 'PATCH');
await request(renewalPath, 400, { revision: firstRevision, startsOn: '2025-01-03' }, owner, 'PATCH');
const { revision: newRevision } = await request(renewalPath, 200, { revision: firstRevision, annualFee: '100000' }, owner, 'PATCH');
await request(`${renewalPath}/approve-terms`, 409, { revision: firstRevision, evidence: '过期卡片 B1' });
await request(`${renewalPath}/sign`, 409, { ...signature, revision: newRevision });
await request(`${renewalPath}/approve-terms`, 200, { revision: newRevision, evidence: '审批附件第二版 B2' });
const signedRenewal = await request(`${renewalPath}/sign`, 200, { ...signature, revision: newRevision });
assert.deepEqual(await request(`${renewalPath}/sign`, 200, { ...signature, revision: newRevision }), signedRenewal);
assert.equal((await request(`/opportunities/${renewal.opportunityId}`)).stage.isWon, true);
const approved = (await request(renewalPath)).approval.current;
assert.equal(approved.revision, newRevision);
assert.deepEqual(approved.basis, { kind: 'original_annual_fee', amount: '120000.00', reason: 'discount' });

const expansionInput = {
  action: 'open_expansion', site: '无锡厂', scope: '无锡厂购置独立许可', amount: '40000', expectedCloseDate: '2025-01-25',
};
const expansion = await request(sales, 200, expansionInput, salesOwner);
assert.deepEqual(await request(sales, 200, expansionInput, salesOwner), expansion);
await request(sales, 409, { ...expansionInput, amount: '50000' }, salesOwner);
await request(`/opportunities/${expansion.opportunityId}`, 409, undefined, owner, 'DELETE');
assert.notEqual(expansion.opportunityId, renewal.opportunityId);
let amounts = await request(`${account}?asOf=${on}`);
assert.equal(amounts.effectiveAnnualFee, '100000.00');
assert.equal(amounts.renewalReduction, '20000.00');
assert.equal(amounts.expansionForecast, '40000.00');
const expansionContract = await request(sales, 200, {
  action: 'draft_sale', saleId: expansion.id, number: `HY-X-${mark}`, name: '无锡厂独立扩容',
  annualFee: '40000', startsOn: '2025-02-01', endsOn: '2026-01-31', scope: expansionInput.scope,
}, salesOwner);
const expansionPath = `/contracts/${expansionContract.contractId}`;
const expansionRevision = (await request(expansionPath)).revision;
await request(`${expansionPath}/sign`, 200, {
  revision: expansionRevision, signedOn: '2025-01-25', signingEvidence: '无锡独立合同归档 C1',
});
amounts = await request(`${account}?asOf=${on}`);
assert.equal(amounts.effectiveAnnualFee, '140000.00');
assert.equal(amounts.expansionForecast, '0.00');
assert.equal(amounts.churnAnnualFee, '0.00');
assert.equal((await request(`${account}?asOf=2025-01-31`)).effectiveAnnualFee, '100000.00');
assert.equal((await request(`${account}?asOf=2024-12-31`)).effectiveAnnualFee, '120000.00');
const contractList = await request(`/contracts?companyId=${company.id}`);
assert.deepEqual(new Set(contractList.items.map((item) => item.id)), new Set([contract.id, renewalContract.contractId, expansionContract.contractId]));

const churn = await request('/contracts', 201, {
  ...draft, number: `CHURN-${mark}`, companyId: anotherCompany.id, opportunityId: null,
});
const churnPath = `/contracts/${churn.id}`;
await request(`${churnPath}/sign`, 200, { revision: churn.revision, signedOn: '2024-01-01', signingEvidence: '原合同 D1' });
const churnSale = await request(`${churnPath}/lifecycle/sales`, 200, { action: 'open_renewal' });
const decline = { action: 'decline_renewal', saleId: churnSale.id, on: '2024-12-19', evidence: '客户明确到期终止 D2' };
await request(`${churnPath}/lifecycle/sales`, 200, decline);
await request(`${churnPath}/lifecycle/sales`, 200, decline);
await request(`${churnPath}/lifecycle/sales`, 409, { ...renewalDraft, saleId: churnSale.id });
assert.equal((await request(`/opportunities/${churnSale.opportunityId}`)).stage.isLost, true);
const churnAccount = `/contracts/company/${anotherCompany.id}/commercial`;
assert.equal((await request(`${churnAccount}?asOf=2024-12-31`)).churnAnnualFee, '0.00');
const churnAmounts = await request(`${churnAccount}?asOf=${on}`);
assert.equal(churnAmounts.churnAnnualFee, '120000.00');
assert.equal(churnAmounts.effectiveAnnualFee, '0.00');
assert.equal((await request(churnPath)).annualFee, '120000.00');
console.log(JSON.stringify({
  delivery: 'passed', valueReview: 'passed', approvals: 'passed', renewal: '100000.00',
  reduction: '20000.00', expansionForecast: '40000.00', effectiveWithExpansion: '140000.00',
  churn: '120000.00', contractId: contract.id, companyId: company.id,
  opportunityId: conversion.opportunityId, leadId: lead.id, salesOwnerId: salesOwner['X-Debug-Profile-Id'],
}));
