// Record the already prepared, fictional demo. No business data is changed.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
if (!['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname)) throw new Error('仅支持本地演示实例');
const out = resolve(process.argv[2] || 'docs/demo/orbit-customer-journey.mp4');
const temp = await mkdtemp(join(tmpdir(), 'orbit-journey-film-'));
const browser = await chromium.launch({ channel: process.env.CRM_E2E_BROWSER_CHANNEL });
try {
  const context = await browser.newContext({ baseURL: base.href, viewport: { width: 1440, height: 900 }, recordVideo: { dir: temp, size: { width: 1440, height: 900 } } });
  const page = await context.newPage();
  const json = async (url) => {
    const result = await context.request.get(url);
    if (!result.ok()) throw new Error(`读取演示记录失败: ${url}`);
    return result.json();
  };
  const lead = (await json('/api/leads?search=%E9%87%87%E8%B4%AD%E7%BA%BF%E7%B4%A2%20%E6%BC%94%E7%A4%BA')).items.find((item) => item.title === '采购线索 演示');
  const contract = (await json('/api/contracts?search=%E6%B5%B7%E5%B2%B3%E5%B9%B4%E5%BA%A6%E5%90%88%E5%90%8C')).items.find((item) => item.number === 'E2E-演示');
  if (!lead?.opportunity?.id || !contract?.id) throw new Error('请先在专用库执行 pnpm demo:journey --reset');
  const caption = async (title, detail) => page.evaluate(({ title, detail }) => {
    document.getElementById('orbit-film-caption')?.remove();
    const panel = document.createElement('aside'); panel.id = 'orbit-film-caption';
    panel.style.cssText = 'position:fixed;bottom:22px;left:50%;transform:translateX(-50%);width:max-content;max-width:85%;padding:12px 20px;background:#142033;color:white;border:1px solid #7588a4;border-radius:10px;z-index:2147483647;pointer-events:none;font:16px/1.5 system-ui,sans-serif;box-shadow:0 8px 32px #0008';
    const heading = document.createElement('strong'); heading.textContent = title;
    const line = document.createElement('div'); line.textContent = detail; line.style.color = '#dbe5f4';
    panel.append(heading, line); document.body.append(panel);
  }, { title, detail });
  const hold = async (title, detail, ms = 7000) => { await caption(title, detail); await page.waitForTimeout(ms); };

  await page.goto('/leads');
  await page.getByPlaceholder('搜索线索、来源渠道、来源记录号、客户公司…').fill('采购线索 演示');
  await page.getByText('采购线索 演示', { exact: true }).first().waitFor();
  await hold('Orbit CRM · 本地客户旅程', '虚构数据已由脚本和 API 预置；以下为浏览器实录', 7500);
  await page.getByText('采购线索 演示', { exact: true }).first().click();
  await page.getByText('已转化的商机', { exact: true }).waitFor();
  await hold('线索来源与首单', '同一客户的原文、负责人和已转化商机保留关联');
  await page.goto(`/deals?record=${lead.opportunity.id}`);
  await page.getByRole('dialog', { name: '首单 演示' }).waitFor();
  await hold('商机详情与历史', '首单关联海岳制造；记录和时间线保留变更');
  await page.goto(`/contracts?record=${contract.id}`);
  await page.getByRole('dialog', { name: '海岳年度合同 演示' }).waitFor();
  await hold('原合同与签署', '签署凭据、合同年费和范围进入真实合同台账');
  await page.getByRole('link', { name: '客户履约' }).click();
  await page.getByRole('heading', { name: '实施交接' }).waitFor();
  await page.getByText('第 1 版 · 已退回', { exact: true }).click();
  await page.getByText('退回意见', { exact: true }).evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await hold('交接退回与修订', '查看第 1 版退回意见；修订后接单并保留历史');
  const project = page.getByRole('heading', { name: '项目已验收' });
  await project.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await hold('上线与客户验收', '实际上线和客户验收分别登记日期、来源及经办人');
  const review = page.getByRole('heading', { name: '价值回访' });
  await review.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await hold('价值回访', '客户回访记录与巡检表支持后续续约讨论');
  const commercial = page.getByRole('heading', { name: '续约与扩容' });
  await commercial.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await hold('续约与独立扩容', '12 万续至 10 万，无锡厂新增 4 万；签署及依据均可追溯', 7500);
  await page.getByText('已生效年费（人民币／年）').evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await hold('同一客户的经营口径', '当前统计日：生效年费 14 万，累计续约缩减 2 万', 8000);
  const video = page.video();
  await context.close();
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', await video.path(), '-t', '89', '-vf', 'fps=24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-movflags', '+faststart', out]);
  console.log(out);
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
