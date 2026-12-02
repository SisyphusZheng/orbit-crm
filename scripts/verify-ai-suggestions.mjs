#!/usr/bin/env node
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const baseUrl = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseUrl.hostname), '需要本地验收实例');
const fixture = JSON.parse(await readFile(process.env.LIFECYCLE_FIXTURE_PATH, 'utf8'));
const { companyId, opportunityId, contractId, salesOwnerId } = fixture;
assert.ok(companyId && opportunityId && contractId && salesOwnerId, '使用 verify-lifecycle.mjs 输出的同一客户');
const owner = { 'X-Workspace-Id': '00000000-0000-4000-8000-0000000000aa' };
const sales = { ...owner, 'X-Debug-Profile-Id': salesOwnerId, 'X-Debug-Role': 'member' };
const wrongMember = { ...sales, 'X-Debug-Profile-Id': randomUUID() };
const marker = randomUUID();

async function request(path, status, input, headers = owner) {
  const response = await fetch(new URL(`/api${path}`, baseUrl), {
    method: input ? 'POST' : 'GET',
    headers: { ...headers, ...(input ? { 'Content-Type': 'application/json' } : {}) },
    body: input ? JSON.stringify(input) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const raw = await response.text();
  assert.equal(response.status, status, `${path} → ${response.status}: ${raw}`);
  return JSON.parse(raw);
}

const endpoint = `/opportunities/${opportunityId}/suggestions`;
const discovery = `/opportunities/${opportunityId}/discovery`;
const create = {
  sourceReference: `HY-纪要-${marker}`, occurredOn: '2025-01-05', authorized: true, mode: 'fixture',
  sourceText: '客户需求：保留苏州厂一条生产线。\n下一决策：将无锡厂扩容作为独立商机评审。',
};

await request('/companies', 200, undefined, wrongMember);
const otherWorkspace = await request('/workspaces', 201, { name: `纪要隔离 ${marker}` });
await request(endpoint, 404, undefined, { 'X-Workspace-Id': otherWorkspace.id });
await request(endpoint, 403, undefined, wrongMember);
await request(endpoint, 403, create, wrongMember);
await request(endpoint, 400, { ...create, authorized: false }, sales);
await request(endpoint, 400, { ...create, sourceText: 'https://example.test/history/meeting.pdf' }, sales);

const before = (await request(discovery, 200, undefined, sales)).discovery?.revision ?? 0;
const saved = await request(endpoint, 201, create, sales);
const replayedSource = await request(endpoint, 200, create, sales);
assert.equal(saved.suggestion.id, replayedSource.suggestion.id);
assert.equal(saved.suggestion.status, 'pending');
assert.equal(saved.suggestion.changes.length, 2);
assert.equal((await request(discovery, 200, undefined, sales)).discovery?.revision ?? 0, before);
const detailPath = `${endpoint}/${saved.suggestion.id}`;
const wrongCitation = {
  action: 'revise', revision: 1,
  changes: [{ field: 'requirement', after: '添加第三条线', quote: '原文不存在这句话' }],
};
await request(`${detailPath}/decision`, 400, wrongCitation, sales);
const revisedText = '确认保留苏州厂一条生产线';
const revised = await request(`${detailPath}/decision`, 200, {
  action: 'revise', revision: 1, changes: [
    { field: 'requirement', after: revisedText, quote: '客户需求：保留苏州厂一条生产线。' },
    { field: 'nextDecision', after: '与客户复核无锡独立扩容', quote: '下一决策：将无锡厂扩容作为独立商机评审。' },
  ],
}, sales);
assert.equal(revised.revision, 2);
const replayPath = `${detailPath}/replay`;
await request(replayPath, 409, { eventId: `old-${marker}`, decision: { action: 'approve', revision: 1 } }, sales);
const event = { eventId: `feishu-${marker}`, decision: { action: 'approve', revision: 2 } };
const confirmed = await Promise.all([request(replayPath, 200, event, sales), request(replayPath, 200, event, sales)]);
assert.deepEqual(confirmed[0], confirmed[1]);
assert.equal(confirmed[0].discoveryRevision, before + 1);
await request(replayPath, 409, { ...event, decision: { action: 'reject', revision: 2, reason: '重复事件不同动作' } }, sales);
const history = (await request(detailPath, 200, undefined, sales)).history;
assert.equal(history.filter(({ channel }) => channel === 'feishu_simulation').length, 1);
assert.equal(history.find(({ input }) => input.action === 'revise').priorState.changes[0].after, '保留苏州厂一条生产线。');
const after = (await request(discovery, 200, undefined, sales)).discovery;
assert.equal(after.revision, before + 1);
assert.equal(after.requirement, revisedText);
assert.equal(after.sourceReference, create.sourceReference);
assert.equal(after.sourceExcerpt, '客户需求：保留苏州厂一条生产线。');
assert.equal(after.nextDecisionOn, null);
assert.equal((await request(`/contracts/${contractId}`, 200)).company.id, companyId);

const contradiction = (await request(endpoint, 201, {
  ...create, sourceReference: `矛盾-${marker}`, sourceText: '客户需求：部署无线网络。\n客户需求：不部署无线网络。',
}, sales)).suggestion;
assert.equal(contradiction.status, 'clarification');
assert.equal(contradiction.changes.length, 0);
const contradictoryDecision = `${endpoint}/${contradiction.id}/decision`;
await request(contradictoryDecision, 409, { action: 'approve', revision: 1 }, sales);
await request(contradictoryDecision, 200, { action: 'reject', revision: 1, reason: '客户尚未统一意见' }, sales);
assert.equal((await request(discovery, 200, undefined, sales)).discovery.revision, after.revision);

let modelValidated = false;
if (process.env.MOCK_MODEL_PORT) {
  let calls = 0;
  const listener = createServer(async (req, res) => {
    const buffers = [];
    for await (const buffer of req) buffers.push(buffer);
    const input = JSON.parse(Buffer.concat(buffers).toString());
    calls += 1;
    const { content } = input.messages[1];
    if (content.includes('模型超时')) return;
    const quote = content.includes('伪造引用') ? '这句没有出现在输入中' : content;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: {
      content: JSON.stringify({ changes: [{ field: 'requirement', after: quote, quote }], clarification: null }),
    } }] }));
  });
  await new Promise((resolve, reject) => {
    listener.on('error', reject);
    listener.listen(Number(process.env.MOCK_MODEL_PORT), '127.0.0.1', resolve);
  });
  try {
    assert.equal((await request(endpoint, 200, undefined, sales)).localModelAvailable, true);
    const model = { ...create, mode: 'local_model' };
    await request(endpoint, 400, { ...model, sourceReference: `无需发送-${marker}`, authorized: false }, sales);
    assert.equal(calls, 0);
    const inferred = (await request(endpoint, 201, { ...model, sourceReference: `模型-${marker}`, sourceText: '客户需要审计导出。' }, sales)).suggestion;
    assert.equal(inferred.status, 'pending');
    assert.equal(inferred.changes[0].quote, '客户需要审计导出。');
    const missing = (await request(endpoint, 201, { ...model, sourceReference: `伪造-${marker}`, sourceText: '伪造引用不会被采用' }, sales)).suggestion;
    assert.equal(missing.status, 'clarification');
    assert.match(missing.clarification, /找不到/);
    const timedOut = (await request(endpoint, 201, { ...model, sourceReference: `超时-${marker}`, sourceText: '模型超时' }, sales)).suggestion;
    assert.equal(timedOut.status, 'clarification');
    assert.match(timedOut.clarification, /手工整理/);
    assert.equal(calls, 3);
    modelValidated = true;
  } finally {
    listener.closeAllConnections();
    await new Promise((resolve) => listener.close(resolve));
  }
}

const pending = (await request(endpoint, 201, { ...create, sourceReference: `转移-${marker}` }, sales)).suggestion;
await request('/workspaces/members/offboard', 200, {
  departingId: salesOwnerId, replacementId: '00000000-0000-0000-0000-000000000000',
});
await request(`${endpoint}/${pending.id}/replay`, 403, {
  eventId: `revoked-${marker}`, decision: { action: 'approve', revision: 1 },
}, sales);
assert.equal((await request(discovery, 200)).discovery.revision, after.revision);
const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(new URL(`/deals/${opportunityId}/suggestions`, baseUrl).href);
  await page.getByText('处理记录', { exact: true }).first().click();
  assert.ok(await page.locator('details[open] ol li').count() > 0, '移动端应显示处理历史');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, '移动端不可横向溢出');
} finally {
  await browser.close();
}
console.log(JSON.stringify({ suggestion: 'passed', modelValidated, opportunityId, companyId }));
