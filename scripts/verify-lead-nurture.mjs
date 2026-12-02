#!/usr/bin/env node
// 使用已迁移的本地验收库，所有业务数据位于本次创建的工作区。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(baseURL.hostname));
const mark = randomUUID().slice(0, 8);
const workspaceName = `线索培育验收 ${mark}`;

async function request(status, path, { value, method = value ? 'POST' : 'GET', workspace } = {}) {
  const response = await fetch(new URL(`/api${path}`, baseURL), {
    method,
    headers: {
      ...(value ? { 'Content-Type': 'application/json' } : {}),
      ...(workspace ? { 'X-Workspace-Id': workspace } : {}),
    },
    body: value ? JSON.stringify(value) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${body.error ?? ''}`);
  return body;
}

const { id: workspace } = await request(201, '/workspaces', { value: { name: workspaceName } });
const get = (path) => request(200, path, { workspace });
const content = [
  '线索名称\t来源渠道\t来源记录号\t客户原话\t客户公司名称\t联系人名称',
  `苏州展位 ${mark}\t展会\t${mark}-1\t  先在苏州试点。  \t海岳\t董工`,
  `苏州展位 ${mark}\t展会\t${mark}-bad`,
  `同一客户 ${mark}\t展会\t${mark}-2\t采购报价仍待同事复核。\t海岳\t许工`,
].join('\n');

const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const page = await browser.newPage({ baseURL: baseURL.href, viewport: { width: 390, height: 900 } });
  await page.goto(`/leads?workspace=${workspace}`);
  await page.getByRole('button', { name: '批量导入' }).click();
  const importForm = page.getByRole('dialog', { name: '批量导入线索' });
  await importForm.getByLabel(/表格内容/).fill(content);
  await importForm.getByRole('button', { name: '导入线索' }).click();
  const results = importForm.getByRole('region', { name: '导入结果' });
  await results.getByText('第 2 行 · 已新增').waitFor();
  await results.getByText(/第 3 行 · 请修正/).waitFor();
  await results.getByText('第 4 行 · 已新增').waitFor();
  await importForm.getByRole('button', { name: '导入线索' }).click();
  await results.getByText('第 2 行 · 已有记录').waitFor();
  await importForm.getByRole('button', { name: '关闭', exact: true }).last().click();

  const list = await get(`/leads?search=${mark}`);
  assert.equal(list.total, 2);
  const leads = await Promise.all(list.items.map(({ id }) => get(`/leads/${id}`)));
  assert.deepEqual(leads.map(({ contactName }) => contactName).sort(), ['董工', '许工'].sort());
  const lead = leads.find(({ contactName }) => contactName === '董工');
  assert.equal(lead.sourceExcerpt, '  先在苏州试点。  ');

  await page.getByText(lead.title, { exact: true }).click();
  const sheet = page.locator('[data-slot=sheet-content]');
  await sheet.getByRole('button', { name: '安排复查' }).click();
  const nurture = page.getByRole('dialog', { name: '安排复查' });
  await nurture.getByLabel(/复查日期/).fill('2027-01-15');
  await nurture.getByRole('button', { name: '保存' }).click();
  await sheet.getByText('培育中', { exact: true }).waitFor();
  assert.equal((await get('/leads?status=nurturing')).items[0].reviewOn, '2027-01-15');
  await sheet.getByRole('button', { name: '认领线索' }).click();
  await sheet.getByText('Dev User', { exact: true }).waitFor();
  await sheet.getByRole('button', { name: '淘汰线索' }).click();
  const discard = page.getByRole('dialog', { name: '淘汰线索' });
  await discard.getByLabel(/淘汰原因/).fill('预算冻结');
  await discard.getByRole('button', { name: '保存' }).click();
  await sheet.getByText('预算冻结', { exact: true }).waitFor();
  assert.equal((await get('/leads?status=discarded')).items[0].id, lead.id);
  await request(409, `/leads/${lead.id}/convert`, { workspace,
    value: { name: '淘汰不能直接转化', company: { name: '海岳' } } });
  const forecast = await get('/dashboard');
  assert.equal(forecast.pipelineTotalAmount, 0);
  assert.equal(forecast.counts.openOpportunities, 0);
  await sheet.getByRole('button', { name: '恢复线索' }).click();
  await sheet.getByText('已认领', { exact: true }).waitFor();
  assert.equal((await get('/leads?status=discarded')).total, 0);
  assert.equal((await get(`/leads/${lead.id}`)).sourceExcerpt, lead.sourceExcerpt);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
} finally {
  await browser.close();
}
console.log('线索培育验收通过：逐行导入反馈、同客户两位联系人、重放去重、复查/淘汰/恢复及预测隔离。');
