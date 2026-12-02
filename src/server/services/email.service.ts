import { randomUUID } from 'node:crypto';
import { Email, type EmailStatus } from '../entities/email';
import { Person } from '../entities/person';
import { AppError } from '../errors';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import { resolveInboundWorkspaceId } from '../domain/inbound-mail-routing';
import { Workspace } from '../entities/workspace';
import { isProductionRuntime, runtimeEnv } from '../env';
import { logActivity } from './activity.service';
import { requireTargetInWorkspace } from './tenant';
import type { TargetType } from '../entities/note';

const RESEND_API = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;

/**
 * 出站邮件：配置 RESEND_API_KEY 走 Resend 真实发送；
 * 未配置时进入开发模拟（落库标记 dev- 前缀 message id，不真实外发）——生产环境静态拒绝。
 * 失败也落库（status=failed）再抛错，便于排障。
 */
export async function sendEmail(
  db: DbExecutor,
  workspaceId: string,
  input: {
    to: string;
    subject: string;
    body: string;
    isHtml?: boolean;
    targetType?: TargetType | null;
    targetId?: string | null;
  },
  actorId: string,
): Promise<Email> {
  if (input.targetType && input.targetId) {
    // 跨租户挂载一律 404，避免把邮件/审计写到别的工作区
    await requireTargetInWorkspace(db, workspaceId, input.targetType, input.targetId);
  }
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM || 'onboarding@resend.dev';

  const saveFailed = async () => {
    const repo = repository(db, Email);
    await repo.save(
      repo.create({
        workspaceId,
        direction: 'out',
        fromAddr: from,
        toAddr: input.to,
        subject: input.subject,
        body: input.body,
        isHtml: input.isHtml ?? false,
        status: 'failed',
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
      }),
    );
  };

  if (!apiKey) {
    // 生产环境不允许「静默模拟发送」：否则用户/审计会以为邮件已发
    if (isProductionRuntime()) {
      throw new AppError(503, '邮件服务未配置（RESEND_API_KEY），当前环境禁止模拟发送');
    }
    return saveOutbound(db, workspaceId, input, from, `dev-${randomUUID()}`, 'sent', actorId);
  }

  let providerMessageId: string;
  try {
    const res = await fetch(RESEND_API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        ...(input.isHtml ? { html: input.body } : { text: input.body }),
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Resend ${res.status}: ${detail.slice(0, 200)}`);
    }
    const payload = (await res.json()) as { id?: string };
    if (!payload.id) throw new Error('Resend 未返回 message id');
    providerMessageId = payload.id;
  } catch (error) {
    await saveFailed();
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'email.send.failed',
        to: input.to,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    // 对外只返回通用文案，上游细节只进日志（避免泄漏 provider 响应/配额信息）
    throw new AppError(502, '邮件发送失败，请稍后重试');
  }

  return saveOutbound(db, workspaceId, input, from, providerMessageId, 'sent', actorId);
}

async function saveOutbound(
  db: DbExecutor,
  workspaceId: string,
  input: {
    to: string;
    subject: string;
    body: string;
    isHtml?: boolean;
    targetType?: TargetType | null;
    targetId?: string | null;
  },
  from: string,
  providerMessageId: string,
  status: EmailStatus,
  actorId: string,
): Promise<Email> {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Email);
    const email = await repo.save(
      repo.create({
        workspaceId,
        direction: 'out',
        fromAddr: from,
        toAddr: input.to,
        subject: input.subject,
        body: input.body,
        isHtml: input.isHtml ?? false,
        status,
        providerMessageId,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
      }),
    );

    if (input.targetType && input.targetId) {
      await logActivity(em, {
        workspaceId,
        targetType: input.targetType,
        targetId: input.targetId,
        type: 'email_sent',
        title: `发送邮件「${input.subject}」→ ${input.to}`,
        meta: { emailId: email.id, providerMessageId },
        actorId,
      });
    }
    return email;
  });
}

/**
 * 入站邮件先按收件地址确定工作区，再在该工作区内匹配联系人。
 * 同一工作区内有 Message-ID 的投递可重试，邮件和时间线只落库一次。
 */
export async function recordInboundEmail(
  db: DbExecutor,
  input: { from: string; to: string; subject: string; body: string; messageId?: string | null },
): Promise<Email> {
  const senderEmail = input.from.replace(/.*</, '').replace(/>.*$/, '').trim().toLowerCase();
  const workspaceId = resolveInboundWorkspaceId(runtimeEnv('INBOUND_WORKSPACE_ROUTES'), input.to);
  const messageId = input.messageId?.trim() || null;

  return withTransaction(db, async (em) => {
    if (!await repository(em, Workspace).existsBy({ id: workspaceId })) {
      throw new AppError(503, '入站邮件路由对应的工作区不可用');
    }
    const repo = repository(em, Email);
    if (messageId) {
      // 串行化同一投递的并发重试。事务结束时 PostgreSQL 自动释放锁。
      await em.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [
        `inbound-email:${workspaceId}:${messageId}`,
      ]);
      const duplicated = await repo.findOneBy({
        workspaceId,
        providerMessageId: messageId,
        direction: 'in',
      });
      if (duplicated) return duplicated;
    }

    const matches = senderEmail
      ? await repository(em, Person).createQueryBuilder('person')
        .where('person.workspaceId = :workspaceId', { workspaceId })
        .andWhere('lower(person.email) = :senderEmail', { senderEmail })
        .take(2)
        .getMany()
      : [];
    const person = matches.length === 1 ? matches[0] : null;

    const email = await repo.save(
      repo.create({
        workspaceId,
        direction: 'in',
        fromAddr: input.from,
        toAddr: input.to,
        subject: input.subject,
        body: input.body,
        isHtml: false,
        status: 'received',
        providerMessageId: messageId,
        targetType: person ? 'person' : null,
        targetId: person?.id ?? null,
      }),
    );

    if (person) {
      await logActivity(em, {
        workspaceId,
        targetType: 'person',
        targetId: person.id,
        type: 'email_received',
        title: `收到邮件「${input.subject}」← ${senderEmail}`,
        meta: { emailId: email.id },
      });
    }
    return email;
  });
}

/** Resend 状态回调回写（delivered / bounced 等）；webhook 无工作区上下文，按 provider id 全局定位。 */
export async function updateEmailStatusByProviderId(
  db: DbExecutor,
  providerMessageId: string,
  status: EmailStatus,
): Promise<void> {
  await repository(db, Email).update({ providerMessageId, direction: 'out' }, { status });
}

export async function listEmails(
  db: DbExecutor,
  workspaceId: string,
  targetType?: TargetType | null,
  targetId?: string | null,
): Promise<Email[]> {
  const qb = repository(db, Email).createQueryBuilder('email');
  qb.where('email.workspaceId = :workspaceId', { workspaceId });
  if (targetType && targetId) {
    // 列表不校验目标存在性：跨租户目标返回空列表（写入路径才做 404 校验）
    qb.andWhere('email.targetType = :targetType AND email.targetId = :targetId', {
      targetType,
      targetId,
    });
  }
  return qb.orderBy('email.createdAt', 'DESC').take(50).getMany();
}
