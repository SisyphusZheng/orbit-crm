/**
 * UI 截图采集（本地 server 需在 :3000 运行）。
 * 用法：node scripts/capture-ui.mjs [输出目录=/tmp/orbit-ui]
 * 依赖：playwright（devDependency）。亮/暗两套主题分别采集主要页面与交互态。
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const OUT = process.argv[2] ?? '/tmp/orbit-ui';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];

const settle = (page) =>
  page
    .waitForLoadState('networkidle', { timeout: 10_000 })
    .catch(() => {})
    .then(() => page.waitForTimeout(900));

async function shoot(ctx, name, fn) {
  const page = await ctx.newPage();
  try {
    await fn(page);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    results.push(`[OK]   ${name}`);
  } catch (error) {
    results.push(`[FAIL] ${name}: ${String(error.message).split('\n')[0]}`);
    try {
      await page.screenshot({ path: path.join(OUT, `${name}-fail.png`) });
    } catch {}
  } finally {
    await page.close();
  }
}

async function table(page) {
  await page.waitForSelector('tbody tr', { timeout: 10_000 });
}

const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
await dark.addInitScript(() => localStorage.setItem('theme', 'dark'));
await shoot(dark, 'dashboard-dark', async (p) => {
  await p.goto(`${BASE}/dashboard`);
  await settle(p);
});
await shoot(dark, 'companies-dark', async (p) => {
  await p.goto(`${BASE}/companies`);
  await settle(p);
  await table(p);
});
await shoot(dark, 'people-dark', async (p) => {
  await p.goto(`${BASE}/people`);
  await settle(p);
  await table(p);
});
await shoot(dark, 'deals-kanban-dark', async (p) => {
  await p.goto(`${BASE}/deals`);
  await settle(p);
});
await shoot(dark, 'deals-table-dark', async (p) => {
  await p.goto(`${BASE}/deals`);
  await settle(p);
  await p.getByRole('button', { name: '表格', exact: true }).click();
  await p.waitForTimeout(800);
  await table(p);
});
await shoot(dark, 'record-sheet-dark', async (p) => {
  await p.goto(`${BASE}/companies`);
  await settle(p);
  await table(p);
  await p.locator('tbody tr').first().click();
  await p.waitForTimeout(1400);
});
await shoot(dark, 'tasks-dark', async (p) => {
  await p.goto(`${BASE}/tasks`);
  await settle(p);
});
await shoot(dark, 'login-dark', async (p) => {
  await p.goto(`${BASE}/login`);
  await settle(p);
});
await shoot(dark, 'command-palette-dark', async (p) => {
  await p.goto(`${BASE}/dashboard`);
  await settle(p);
  await p.keyboard.press('Meta+k');
  await p.keyboard.press('Control+k');
  await p.waitForTimeout(900);
});
await dark.close();

const light = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
await shoot(light, 'dashboard-light', async (p) => {
  await p.goto(`${BASE}/dashboard`);
  await settle(p);
});
await shoot(light, 'companies-light', async (p) => {
  await p.goto(`${BASE}/companies`);
  await settle(p);
  await table(p);
});
await shoot(light, 'deals-kanban-light', async (p) => {
  await p.goto(`${BASE}/deals`);
  await settle(p);
});
await light.close();

await browser.close();
console.log(results.join('\n'));
console.log(`OUT: ${OUT}`);
