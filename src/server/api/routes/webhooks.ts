import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { inboundEmailSchema, resendStatusSchema } from '../schemas';
import { validationHook } from '../validation';
import { recordInboundEmail, updateEmailStatusByProviderId } from '../../services/email.service';
import type { EmailStatus } from '../../entities/email';
import type { ApiEnv } from '../context';
import { isProductionRuntime, runtimeEnv } from '../../env';

/** 常量时间字符串比较：先做 sha256 归一化长度，避免 timingSafeEqual 的长度相关提前返回。 */
function timingSafeStringEqual(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Svix secret 是 base64（`whsec_` 前缀后），标准实现必须 base64 解码后再作为 HMAC key。
 * 兼容非 svix 形态的明文 secret：不像 base64 时退回 utf8，避免误配后完全无法联调。
 */
function decodeSvixSecret(secret: string): Buffer {
  const raw = secret.replace(/^whsec_/, '');
  const looksBase64 = /^[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length % 4 === 0;
  return looksBase64 ? Buffer.from(raw, 'base64') : Buffer.from(raw, 'utf8');
}

/** Svix 签名校验（Resend webhook 标准）：签名 = base64(HMAC-SHA256(secret, `${id}.${ts}.${payload}`)) */
function verifySvix(
  secret: string | undefined,
  headers: Record<string, string>,
  payload: string,
): boolean {
  if (!secret) {
    // 未配置 secret 时仅生产环境拒绝（fail-closed），开发环境放行便于联调
    return !isProductionRuntime();
  }
  const id = headers['svix-id'];
  const timestamp = headers['svix-timestamp'];
  const signature = headers['svix-signature'];
  if (!id || !timestamp || !signature) return false;

  // 防重放：5 分钟时间戳窗口
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 5 * 60) return false;

  const expected = createHmac('sha256', decodeSvixSecret(secret))
    .update(`${id}.${timestamp}.${payload}`)
    .digest('base64');
  const provided = signature.split(' ').find((part) => part.startsWith('v1,'))?.slice(3);
  if (!provided) return false;

  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 入站转发共享密钥守卫：常量时间比较；未配置时仅本地放行，生产 fail-closed。 */
function inboundSecretGuard(c: Context<ApiEnv>): Response | null {
  const secret = runtimeEnv('INBOUND_SECRET');
  if (!secret) {
    return isProductionRuntime() ? c.json({ error: '未授权' }, 401) : null;
  }
  const provided = c.req.header('x-inbound-secret');
  return timingSafeStringEqual(provided, secret) ? null : c.json({ error: '未授权' }, 401);
}

/**
 * 外部系统回调通道（无登录态，各自用密钥校验）：
 * - POST /resend   Resend 投递状态回调（svix 签名）
 * - POST /inbound  入站邮件转发（Cloudflare Email Worker，X-INBOUND-SECRET）
 */
export const webhooksRouter = new Hono<ApiEnv>()
  .post('/resend', async (c) => {
    const raw = await c.req.text();
    if (!verifySvix(runtimeEnv('RESEND_WEBHOOK_SECRET'), c.req.header(), raw)) {
      return c.json({ error: '签名校验失败' }, 401);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return c.json({ error: '请求体不是合法 JSON' }, 400);
    }
    const parsed = resendStatusSchema.safeParse(payload);
    if (!parsed.success) {
      // 未识别的事件类型直接 ack，避免 Resend 无限重试
      return c.json({ ok: true, skipped: true });
    }
    const statusMap: Record<string, EmailStatus> = {
      'email.sent': 'sent',
      'email.delivered': 'delivered',
      'email.bounced': 'bounced',
      'email.complained': 'bounced',
      'email.delivery_delayed': 'sent',
    };
    const status = statusMap[parsed.data.type];
    if (status) {
      const db = c.get('db');
      await updateEmailStatusByProviderId(db, parsed.data.data.email_id, status);
    }
    return c.json({ ok: true });
  })
  .post(
    '/inbound',
    async (c, next) => {
      const denied = inboundSecretGuard(c);
      if (denied) return denied;
      await next();
    },
    zValidator('json', inboundEmailSchema, validationHook),
    async (c) => {
      const db = c.get('db');
      // 幂等：同 messageId 重投不会写重复邮件（service 内按 providerMessageId 去重）
      const email = await recordInboundEmail(db, c.req.valid('json'));
      return c.json({ ok: true, id: email.id, attached: email.targetId !== null }, 201);
    },
  );
