import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { requireNonDemoAccount } from '../../middleware/demo-account';
import { emailListQuerySchema, emailSendSchema } from '../schemas';
import { validationHook } from '../validation';
import { listEmails, sendEmail } from '../../services/email.service';
import type { ApiEnv } from '../context';

/** 邮件往来：出站经 Resend（未配置 key 时开发模拟），入站由 Email Worker 落 /webhooks/inbound */
export const emailsRouter = new Hono<ApiEnv>()
  .get('/', zValidator('query', emailListQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    const { targetType, targetId } = c.req.valid('query');
    return c.json(await listEmails(db, c.var.workspace.id, targetType, targetId));
  })
  .post('/', requireNonDemoAccount, zValidator('json', emailSendSchema, validationHook), async (c) => {
    const db = c.get('db');
    const email = await sendEmail(
      db,
      c.var.workspace.id,
      c.req.valid('json'),
      c.var.profile.id,
    );
    return c.json(email, 201);
  });
