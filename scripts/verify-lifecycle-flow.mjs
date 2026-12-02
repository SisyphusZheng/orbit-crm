#!/usr/bin/env node
// Browser integration test for a disposable local database; creates fictitious records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(baseURL.hostname), '需要本地验收实例');
const marker = process.env.CRM_JOURNEY_MARKER || randomUUID();
const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Shanghai', year: 'numeric' }).format(new Date()));
const workspace = '00000000-0000-4000-8000-0000000000aa';
const actor = '00000000-0000-0000-0000-000000000000';
const headers = { 'X-Workspace-Id': workspace, 'Content-Type': 'application/json' };
async function post(path, body, expected = 201) {
  const response = await fetch(new URL(`/api${path}`, baseURL), { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await response.text();
  assert.equal(response.status, expected, `${path}: ${text}`);
  return JSON.parse(text);
}
const company = await post('/companies', { name: `海岳制造 ${marker}` });
const person = await post('/people', { firstName: `张晓丽 ${marker}`, companyId: company.id });
const lead = await post('/leads', { title: `采购线索 ${marker}`, channel: '会议', sourceReference: marker, sourceExcerpt: '需要巡检两条产线', companyName: `海岳制造 ${marker}`, contactName: `张晓丽 ${marker}` });
await post(`/leads/${lead.id}/claim`, {}, 200);
const conversion = await post(`/leads/${lead.id}/convert`, { name: `首单 ${marker}`, company: { id: company.id }, contact: { id: person.id } });
const original = await fetch(new URL(`/api/opportunities/${conversion.opportunityId}`, baseURL), { headers });
assert.equal(original.status, 200);
assert.equal((await original.json()).companyId, company.id);
const contract = await post('/contracts', { name: `海岳年度合同 ${marker}`, number: `E2E-${marker}`, companyId: company.id, opportunityId: conversion.opportunityId,
  annualFee: '120000', startsOn: `${year - 1}-01-01`, endsOn: `${year - 1}-12-31`, scope: '两条生产线巡检' });
await post(`/contracts/${contract.id}/sign`, { revision: contract.revision, signedOn: `${year - 1}-01-01`, signingEvidence: '归档签署凭据' }, 200);
const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
const context = await browser.newContext({ baseURL: baseURL.href, viewport: { width: 1440, height: 1000 },
  ...(process.env.CRM_JOURNEY_VIDEO_DIR ? { recordVideo: { dir: process.env.CRM_JOURNEY_VIDEO_DIR } } : {}),
});
if (process.env.CRM_LIFECYCLE_TRACE) await context.tracing.start({ screenshots: true, snapshots: true });
try {
  const page = await context.newPage();
  await page.goto(`/contracts/${contract.id}/lifecycle`);
  await page.getByRole('heading', { name: '实施交接' }).waitFor();
  async function fillHandoff() {
    await page.getByLabel('交付厂区').fill('苏州工厂');
    await page.getByLabel('实施负责人').selectOption(actor);
    await page.getByLabel('客户验收人').selectOption(person.id);
    await page.getByLabel('包含范围').fill('两条产线');
    await page.getByLabel('排除范围').fill('第三条产线');
    await page.getByLabel('计划日期依据或待确认项').fill('客户计划待确认');
    await page.getByLabel('未决问题').fill('网络接入待确认');
  }
  await fillHandoff();
  await page.getByRole('button', { name: '提交交接', exact: true }).click();
  await page.getByText('第 1 版 · 待实施接单').waitFor();
  await page.getByLabel('退回意见').fill('请补充网络方案');
  await page.getByRole('button', { name: '退回交接' }).click();
  await page.getByText('第 1 版 · 已退回').first().waitFor();
  await page.getByLabel('未决问题').fill('网络方案已确认');
  await page.getByRole('button', { name: '重新提交交接' }).click();
  await page.getByText('第 2 版 · 待实施接单').waitFor();
  await page.getByRole('button', { name: '接单并创建项目' }).click();
  await page.getByRole('heading', { name: '实施项目' }).waitFor();
  await page.getByLabel('实际上线来源').fill('苏州工厂上线记录' );
  await page.getByRole('button', { name: '登记实际上线' }).click();
  await page.getByLabel('客户确认来源').fill('张晓丽客户验收邮件');
  await page.getByRole('button', { name: '登记客户验收' }).click();
  await page.getByRole('heading', { name: '项目已验收' }).waitFor();
  await page.getByLabel('价值观察').fill('巡检时间从三十分钟降至十八分钟');
  await page.getByLabel('证据来源').fill('客户回访记录与巡检表');
  await page.getByLabel('后续行动').fill('次月复核');
  await page.getByRole('button', { name: '登记价值回访' }).click();
  await page.getByText('客户回访记录与巡检表').waitFor();
  await page.getByRole('button', { name: '生成续约商机' }).click();
  await page.getByText('原合同续约 · 在谈').waitFor();
  await page.getByText('新增扩容商机', { exact: true }).click();
  await page.getByLabel('扩容厂区').fill('无锡工厂');
  await page.getByLabel('新增范围').fill('无锡一条产线');
  await page.getByLabel('预计新增年费（人民币元）').fill('40000');
  await page.getByRole('button', { name: '创建扩容商机' }).click();
  await page.getByText('无锡工厂独立扩容 · 在谈').waitFor();
  for (const kind of ['续约', '扩容']) {
    const container = page.locator('div.space-y-4.border-t.pt-4').filter({ has: page.getByRole('heading', { name: kind === '续约' ? '原合同续约 · 在谈' : '无锡工厂独立扩容 · 在谈' }) });
    await container.getByText(`起草${kind}合同`, { exact: true }).click();
    const form = container.getByRole('form', { name: '创建合同草稿' });
    await form.getByLabel('合同编号').fill(`${kind}-${marker}`);
    await form.getByLabel('合同年费（人民币元）').fill(kind === '续约' ? '100000' : '40000');
    if (kind === '扩容') await form.getByLabel('合同生效日').fill(`${year}-01-01`);
    await form.getByLabel('合同到期日').fill(`${year + 1}-12-31`);
    await form.getByRole('button', { name: '创建合同草稿' }).click();
    await container.getByRole('link', { name: '打开合同草稿' }).click();
    const sheet = page.getByRole('dialog').filter({ has: page.getByText(`${kind}-${marker}`, { exact: true }) });
    if (kind === '续约') {
      await sheet.getByRole('button', { name: '批准商业条款' }).click();
      const approval = page.getByRole('dialog', { name: '批准商业条款' });
      await approval.getByLabel('批准依据').fill('负责人批准续约缩减');
      await approval.getByRole('button', { name: '确认批准' }).click();
      await approval.waitFor({ state: 'hidden' });
    }
    await sheet.getByRole('button', { name: '登记签署' }).click();
    const sign = page.getByRole('dialog', { name: '登记签署' });
    await sign.getByLabel('签署凭据').fill(`${kind}签署归档`);
    await sign.getByRole('button', { name: '确认签署' }).click();
    await sign.waitFor({ state: 'hidden' });
    await page.goto(`/contracts/${contract.id}/lifecycle`);
    await page.getByRole('heading', { name: '续约与扩容' }).waitFor();
  }
  const salesResponse = await fetch(new URL(`/api/contracts/${contract.id}/lifecycle/sales`, baseURL), { headers });
  assert.equal(salesResponse.status, 200);
  const sales = await salesResponse.json();
  assert.equal(sales.company.id, company.id);
  assert.equal(sales.sales.length, 2);
  assert.equal(sales.effectiveAnnualFee, '140000.00');
  assert.equal(sales.expansionForecast, '0.00');
  assert.equal(sales.renewalReduction, '20000.00');
  for (const sale of sales.sales) {
    assert.equal(sale.originalContractId, contract.id);
    assert.ok(sale.successorSignedOn);
    assert.equal(sale.successorAnnualFee, sale.kind === 'renewal' ? '100000.00' : '40000.00');
    const response = await fetch(new URL(`/api/opportunities/${sale.opportunityId}`, baseURL), { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).companyId, company.id);
  }
  await page.reload();
  await page.getByText('苏州工厂上线记录' ).waitFor();
  await page.getByText('张晓丽客户验收邮件').waitFor();
  console.log('履约浏览器验收通过：线索到首单、合同、退回、接单、验收、回访、续约与扩容。');
} catch (error) {
  if (process.env.CRM_LIFECYCLE_TRACE) await context.tracing.stop({ path: process.env.CRM_LIFECYCLE_TRACE });
  throw error;
} finally {
  await context.close();
  await browser.close();
}
