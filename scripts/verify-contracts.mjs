#!/usr/bin/env node
// 使用已迁移的本地验收库。脚本会写入两组带随机标记的虚构数据。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const baseUrl = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseUrl.hostname), '需要本地验收实例');
const mark = randomUUID();
const defaultWorkspace = '00000000-0000-4000-8000-0000000000aa';
const a = { 'X-Workspace-Id': defaultWorkspace };

async function request(path, status, { method = 'GET', body, headers } = {}) {
  const response = await fetch(new URL(`/api${path}`, baseUrl), {
    method,
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const raw = await response.text();
  assert.equal(response.status, status, `${method} ${path}: ${raw}`);
  return JSON.parse(raw);
}

function post(path, status, body, headers = a) {
  return request(path, status, { method: 'POST', body, headers });
}

function patch(path, status, body, headers = a) {
  return request(path, status, { method: 'PATCH', body, headers });
}

await request('/ready', 200);
const workspace = await post('/workspaces', 201, { name: `合同验收 ${mark}` });
const b = { 'X-Workspace-Id': workspace.id };
const member = { ...a, 'X-Debug-Role': 'member' };

const companyA = await post('/companies', 201, { name: `海岳制造 ${mark}` });
const otherCompanyA = await post('/companies', 201, { name: `另一客户 ${mark}` });
const companyB = await post('/companies', 201, { name: `工作区 B 客户 ${mark}` }, b);
const [stageA] = await request('/pipeline-stages', 200, { headers: a });
const [stageB] = await request('/pipeline-stages', 200, { headers: b });
const dealA = await post('/opportunities', 201, {
  name: `苏州厂年费 ${mark}`, stageId: stageA.id, companyId: companyA.id, amount: 9,
});
const dealB = await post('/opportunities', 201, {
  name: `B 项目 ${mark}`, stageId: stageB.id, companyId: companyB.id,
}, b);

const draft = { name: `客户年度许可 ${mark}`, number: `HY-${mark}`, companyId: companyA.id };
await post('/contracts', 404, { ...draft, companyId: companyB.id });
await post('/contracts', 404, { ...draft, opportunityId: dealB.id });
await post('/contracts', 400, { ...draft, companyId: otherCompanyA.id, opportunityId: dealA.id });

const { id, revision } = await post('/contracts', 201, { ...draft, opportunityId: dealA.id }, member);
const recordPath = `/contracts/${id}`;
const signPath = `${recordPath}/sign`;
assert.equal(revision, 1);
await post('/contracts', 409, draft);
const bContract = await post('/contracts', 201, { ...draft, companyId: companyB.id }, b);
await request(recordPath, 404, { headers: b });
await patch(recordPath, 404, { revision, name: '越界编辑' }, b);
const aList = await request(`/contracts?search=${mark}&sortBy=annualFee&pageSize=1`, 200, { headers: a });
assert.deepEqual(aList.items.map((item) => item.id), [id]);
assert.equal(aList.total, 1);
const bList = await request(`/contracts?search=${mark}`, 200, { headers: b });
assert.deepEqual(bList.items.map((item) => item.id), [bContract.id]);
const laterDraft = await post('/contracts', 201, { ...draft, number: `${draft.number}-2` });
for (const [page, expectedId] of [[1, laterDraft.id], [2, id]]) {
  const list = await request(`/contracts?search=${mark}&page=${page}&pageSize=1`, 200, { headers: a });
  assert.deepEqual(list.items.map((item) => item.id), [expectedId]);
  assert.equal(list.total, 2);
}
const bAccess = await request('/contracts', 403, {
  headers: { ...b, 'X-Debug-Profile-Id': randomUUID(), 'X-Debug-Role': 'member' },
});
assert.match(bAccess.error, /无权访问/);

const memberDetail = await request(recordPath, 200, { headers: member });
assert.equal(memberDetail.canSign, false);
assert.equal(memberDetail.status, 'draft');
assert.equal(memberDetail.opportunity.id, dealA.id);
const signature = { signedOn: '2001-03-01', signingEvidence: '演示归档 HY 篇' };
await post(signPath, 403, { revision, ...signature }, member);
await post(signPath, 400, { revision, ...signature });
await patch(recordPath, 400, { revision, companyId: otherCompanyA.id });
await patch(recordPath, 404, { revision, opportunityId: dealB.id });

const terms = {
  revision,
  scope: '苏州工厂年度许可，包括两条产线。',
  annualFee: '120000.25',
  startsOn: '2001-03-01',
  endsOn: '2002-02-28',
};
const updates = await Promise.all([
  fetch(new URL(`/api${recordPath}`, baseUrl), {
    method: 'PATCH', headers: { ...a, 'Content-Type': 'application/json' }, body: JSON.stringify(terms),
    signal: AbortSignal.timeout(15_000),
  }),
  fetch(new URL(`/api${recordPath}`, baseUrl), {
    method: 'PATCH', headers: { ...a, 'Content-Type': 'application/json' }, body: JSON.stringify(terms),
    signal: AbortSignal.timeout(15_000),
  }),
]);
assert.deepEqual(updates.map(({ status }) => status).sort(), [200, 409]);
await patch(recordPath, 400, { revision: 2, endsOn: '2001-02-28' });
await post(signPath, 409, { revision: 1, ...signature });
await post(signPath, 200, { revision: 2, ...signature });
await post(signPath, 409, { revision: 3, ...signature });
await patch(recordPath, 409, { revision: 3, annualFee: '1' });

await request(`/companies/${companyA.id}`, 409, { method: 'DELETE', headers: a });
await request(`/opportunities/${dealA.id}`, 409, { method: 'DELETE', headers: a });
await patch(`/opportunities/${dealA.id}`, 409, { companyId: otherCompanyA.id });
const dealAfter = await request(`/opportunities/${dealA.id}`, 200, { headers: a });
assert.equal(dealAfter.companyId, companyA.id);
assert.equal(dealAfter.amount, 9);

const signed = await request(recordPath, 200, { headers: a });
assert.equal(signed.status, 'expired');
assert.equal(signed.annualFee, '120000.25');
assert.equal(signed.signingEvidence, signature.signingEvidence);
assert.equal(signed.canSign, false);
console.log('合同验收通过：双租户隔离、客户/商机归属、成员权限、并发编辑、登记签署及关联保护。');
