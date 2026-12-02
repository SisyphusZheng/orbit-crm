import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:3000');
if (!['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname)) {
  throw new Error('请使用运行在本机的合成演示库');
}
const output = resolve(process.argv[2] ?? 'docs/demo/orbit-crm-demo.mp4');
const temporary = await mkdtemp(join(tmpdir(), 'orbit-demo-video-'));
const size = { width: 1664, height: 936 };
const dealName = '北辰设备巡检试点';
let browser;
try {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  const context = await browser.newContext({
    viewport: size,
    recordVideo: { dir: temporary, size },
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);

  async function caption(title, description) {
    await page.evaluate(({ title, description }) => {
      document.getElementById('orbit-demo-caption')?.remove();
      const panel = document.createElement('aside');
      panel.id = 'orbit-demo-caption';
      panel.style.cssText = 'position:fixed;bottom:24px;left:50%;translate:-50% 0;min-width:350px;max-width:72%;padding:12px 20px;background:#171b24;color:#fff;border:1px solid #54607a;border-radius:12px;box-shadow:0 12px 36px #0009;z-index:2147483647;pointer-events:none;font:16px/1.5 system-ui,sans-serif;white-space:nowrap';
      const heading = document.createElement('strong');
      heading.textContent = title;
      const text = document.createElement('div');
      text.style.color = '#c6cfe0';
      text.textContent = description;
      panel.append(heading, text);
      document.body.append(panel);
    }, { title, description });
  }

  await page.goto(new URL('/companies', base).href);
  await page.getByText('华翔精密制造股份有限公司', { exact: true }).first().waitFor();
  await caption('Orbit CRM · B2B 销售工作台', '虚构演示数据 · 从客户记录进入销售流程');
  await page.waitForTimeout(6500);
  await page.getByText('华翔精密制造股份有限公司', { exact: true }).first().click();
  await page.getByRole('dialog').getByText('华翔精密制造股份有限公司', { exact: true }).first().waitFor();
  await caption('客户记录', '在同一处查看公司字段、商机和跟进记录');
  await page.waitForTimeout(6500);

  await page.goto(new URL('/deals', base).href);
  await page.getByText('商务谈判', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: '新建商机', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('商机名称').fill(dealName);
  await form.getByLabel('金额').fill('180000');
  await form.getByRole('combobox').first().click();
  await page.getByRole('option', { name: '商务谈判', exact: true }).click();
  await form.getByRole('combobox').nth(1).click();
  await page.getByRole('option', { name: '华翔精密制造股份有限公司', exact: true }).click();
  await form.getByRole('button', { name: '预计成交日' }).click();
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await caption('新建商机', '关联客户，填写金额并选择当前销售阶段');
  await page.waitForTimeout(8500);
  await form.getByRole('button', { name: '创建', exact: true }).click();
  await form.waitFor({ state: 'hidden' });

  const lostHeader = page.getByText('输单', { exact: true }).first();
  await lostHeader.scrollIntoViewIfNeeded();
  const source = page.getByText(dealName, { exact: true });
  await source.waitFor();
  await caption('销售看板', '拖动卡片到输单列，记录本次结果');
  await page.waitForTimeout(6000);
  const start = await source.boundingBox();
  const end = await lostHeader.locator('..').locator('..').boundingBox();
  if (!start || !end) throw new Error('无法定位商机或目标列');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + 60, { steps: 24 });
  await page.waitForTimeout(300);
  await page.mouse.up();

  const reason = page.getByRole('dialog');
  await reason.getByRole('combobox').click();
  await page.getByRole('option', { name: /预算/ }).click();
  await caption('关闭商机', '记录具体输单原因，供时间线和复盘统计使用');
  await page.waitForTimeout(7500);
  await reason.getByRole('button', { name: '确认移入' }).click();
  await reason.waitFor({ state: 'hidden' });
  await source.click();

  const sheet = page.getByRole('dialog');
  const activity = sheet.getByText(/阶段：Negotiation → Lost/);
  await activity.scrollIntoViewIfNeeded();
  await caption('记录时间线', '阶段变更和关闭结果随记录保留');
  await page.waitForTimeout(9500);

  await page.goto(new URL('/dashboard', base).href);
  const report = page.getByText('输单原因分布', { exact: true }).first();
  await report.scrollIntoViewIfNeeded();
  await caption('仪表盘复盘', '按当前工作区查看赢单率、阶段分布和输单原因');
  await page.waitForTimeout(14000);
  const video = page.video();
  await context.close();
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', await video.path(),
    '-vf', 'fps=24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-crf', '23', '-movflags', '+faststart', output,
  ]);
  console.log(output);
} finally {
  await browser?.close();
  await rm(temporary, { recursive: true, force: true });
}
