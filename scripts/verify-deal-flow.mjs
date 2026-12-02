import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { chromium } from 'playwright';

const baseUrl = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
const tracePath = process.env.CRM_E2E_TRACE;
const rejectedMoveMessage = '浏览器验收：模拟阶段移动失败';

async function waitForReadiness() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(new URL('/api/ready', baseUrl), {
        signal: AbortSignal.timeout(3_000),
      });
      if (response.ok) return;
    } catch {
      // Next.js may still be starting.
    }
    await setTimeout(1_000);
  }
  throw new Error(`服务未就绪：${new URL('/api/ready', baseUrl)}`);
}

async function dragCard(page, title, destination) {
  await destination.scrollIntoViewIfNeeded();
  const sourceBox = await title.boundingBox();
  const targetBox = await destination.boundingBox();
  assert.ok(sourceBox && targetBox, '拖拽源和目标阶段均应可见');

  const x = sourceBox.x + sourceBox.width / 2;
  const y = sourceBox.y + sourceBox.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y, { steps: 3 });
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + 28, { steps: 14 });
  await page.mouse.up();
}

async function runDealFlow() {
  await waitForReadiness();
  const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
  try {
    const context = await browser.newContext({
      baseURL: baseUrl.href,
      viewport: { width: 1440, height: 1000 },
    });
    if (tracePath) await context.tracing.start({ screenshots: true, snapshots: true });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      const name = `浏览器验收商机 ${randomUUID()}`;
      const column = (label) => page.getByRole('group', { name: label, exact: true });
      const negotiation = column('商务谈判');
      const lost = column('输单');
      const won = column('赢单');
      const cardTitle = (stage) => stage.getByText(name, { exact: true });

      await page.goto('/deals');
      await negotiation.getByRole('button', { name: '新建', exact: true }).click();
      const createDialog = page.getByRole('dialog', { name: '新建商机' });
      await createDialog.getByLabel('商机名称 *').fill(name);
      const [created] = await Promise.all([
        page.waitForResponse((response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/opportunities',
        ),
        createDialog.getByRole('button', { name: '创建', exact: true }).click(),
      ]);
      assert.equal(created.status(), 201);
      const { id } = await created.json();
      assert.ok(id, '创建接口应返回商机 ID');
      await createDialog.waitFor({ state: 'hidden' });
      await cardTitle(negotiation).waitFor();

      const movePath = `/api/opportunities/${id}/move`;
      await dragCard(page, cardTitle(negotiation), lost);
      const reasonDialog = page.getByRole('dialog', { name: '移入「输单」' });
      await reasonDialog.getByRole('combobox', { name: '输单原因' }).click();
      await page.getByRole('option', { name: '竞品胜出', exact: true }).click();
      const [moved] = await Promise.all([
        page.waitForResponse((response) =>
          response.request().method() === 'PATCH' && new URL(response.url()).pathname === movePath,
        ),
        reasonDialog.getByRole('button', { name: '确认移入' }).click(),
      ]);
      assert.equal(moved.status(), 200);
      await reasonDialog.waitFor({ state: 'hidden' });

      await page.reload();
      await cardTitle(lost).click();
      const record = page.getByRole('dialog', { name });
      await record.getByText('竞品胜出', { exact: true }).waitFor();
      await record.getByText('关闭于', { exact: true }).waitFor();
      await record.getByText('阶段：Negotiation → Lost', { exact: true }).waitFor();
      await record.getByRole('button', { name: '关闭', exact: true }).click();
      await record.waitFor({ state: 'hidden' });

      // Hold the simulated response until the optimistic state is visible.
      const responseGate = Promise.withResolvers();
      await page.route(movePath, async (route) => {
        await responseGate.promise;
        await route.fulfill({ status: 503, json: { error: rejectedMoveMessage } });
      });
      try {
        await dragCard(page, cardTitle(lost), won);
        await cardTitle(won).waitFor();
      } finally {
        responseGate.resolve();
      }
      await page.getByText(rejectedMoveMessage, { exact: true }).waitFor();
      await cardTitle(lost).waitFor();
      await cardTitle(won).waitFor({ state: 'hidden' });

      const removed = await context.request.delete(`/api/opportunities/${id}`);
      assert.ok(removed.ok(), `清理验收商机失败：HTTP ${removed.status()}`);
      console.log('商机流程通过：创建、拖拽输单、刷新后保留原因及时间线、移动失败后回滚。');
    } catch (error) {
      if (tracePath) await context.tracing.stop({ path: tracePath });
      throw error;
    }
  } finally {
    await browser.close();
  }
}

await runDealFlow();
