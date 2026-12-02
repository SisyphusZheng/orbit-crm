import type { EntityManager } from 'typeorm';
import { isConstraintError } from '../db/constraint-error';
import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import { sourceBacked, type SuggestionChange, type SuggestionDecision, type SuggestionSource } from '../domain/ai-suggestion';
import { workspaceBusinessDate } from '../domain/workspace-clock';
import { discoverySchema } from '../domain/deal-discovery';
import type { LifecycleActor } from '../domain/lifecycle';
import type { WorkspaceRole } from '../domain/workspace-constants';
import { DealDiscovery } from '../entities/deal-discovery';
import { Opportunity } from '../entities/opportunity';
import { isLocalDevelopment } from '../env';
import { AppError } from '../errors';
import { saveDiscovery } from './deal-discovery.service';
import { requireLifecycleActor } from './lifecycle-actor';
import { localModelAvailable, proposeMinutes } from './local-minutes-adapter';

interface Context {
  workspaceId: string;
  timeZone: string;
  opportunityId: string;
  actorId: string;
  role: WorkspaceRole;
}

export interface MinutesSuggestion {
  id: string;
  sourceReference: string;
  occurredOn: string;
  sourceText: string;
  mode: SuggestionSource['mode'];
  status: 'pending' | 'clarification' | 'approved' | 'rejected';
  revision: number;
  targetRevision: number;
  beforeValues: Record<SuggestionChange['field'], string | null>;
  changes: SuggestionChange[];
  clarification: string | null;
  submittedAt: string;
  submittedBy: LifecycleActor;
}

type Outcome = { id: string; revision: number; status: MinutesSuggestion['status']; discoveryRevision?: number };
interface SuggestionEvent {
  channel: 'web' | 'feishu_simulation';
  actor: LifecycleActor;
  input: SuggestionDecision;
  priorState: Pick<MinutesSuggestion, 'revision' | 'targetRevision' | 'status' | 'beforeValues' | 'changes' | 'clarification'>;
  result: Outcome;
  createdAt: string;
}

async function authorizedDeal(db: DbExecutor, ctx: Context, lock = false) {
  const deal = await repository(db, Opportunity).findOne({
    where: { id: ctx.opportunityId, workspaceId: ctx.workspaceId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!deal) throw AppError.notFound('商机不存在');
  if (ctx.role === 'member' && deal.ownerId !== ctx.actorId) {
    throw AppError.forbidden('请由商机负责人或工作区管理员处理纪要建议');
  }
  return deal;
}

function currentDiscovery(db: DbExecutor, { workspaceId, opportunityId }: Context) {
  return repository(db, DealDiscovery).findOneBy({ workspaceId, opportunityId });
}

function beforeValues(current: DealDiscovery | null) {
  return { requirement: current?.requirement ?? null, nextDecision: current?.nextDecision ?? null };
}

const readColumns = `
  id, "sourceReference", "occurredOn"::text, "sourceText", mode, status, revision, "targetRevision",
  "beforeValues", changes, clarification, "submittedAt", "submittedBy"
`;

export async function listMinutesSuggestions(db: DbExecutor, ctx: Context) {
  const deal = await authorizedDeal(db, ctx);
  const suggestions = await rawQuery<MinutesSuggestion[]>(db, `
    SELECT ${readColumns} FROM public.ai_suggestions
    WHERE "workspaceId" = $1 AND "opportunityId" = $2 ORDER BY "submittedAt" DESC, id LIMIT 30
  `, [ctx.workspaceId, ctx.opportunityId]);
  return {
    opportunity: { id: deal.id, name: deal.name, companyId: deal.companyId },
    suggestions, localModelAvailable: localModelAvailable(), simulationAvailable: isLocalDevelopment(),
    today: workspaceBusinessDate(ctx.timeZone),
  };
}

async function requiredSuggestion(db: DbExecutor, ctx: Context, id: string) {
  const [suggestion] = await rawQuery<MinutesSuggestion[]>(db, `
    SELECT ${readColumns} FROM public.ai_suggestions
    WHERE "workspaceId" = $1 AND "opportunityId" = $2 AND id = $3
  `, [ctx.workspaceId, ctx.opportunityId, id]);
  if (!suggestion) throw AppError.notFound('纪要建议不存在');
  return suggestion;
}

export async function getMinutesSuggestion(db: DbExecutor, ctx: Context, id: string) {
  await authorizedDeal(db, ctx);
  const suggestion = await requiredSuggestion(db, ctx, id);
  const history = await rawQuery<SuggestionEvent[]>(db, `
    SELECT channel, actor, input, result, "priorState", "createdAt" FROM public.ai_suggestion_events
    WHERE "workspaceId" = $1 AND "suggestionId" = $2 ORDER BY "createdAt" DESC, id
  `, [ctx.workspaceId, id]);
  return { suggestion, history };
}

async function existingSource(db: DbExecutor, ctx: Context, source: SuggestionSource) {
  const [existing] = await rawQuery<MinutesSuggestion[]>(db, `
    SELECT ${readColumns} FROM public.ai_suggestions
    WHERE "workspaceId" = $1 AND "opportunityId" = $2 AND "sourceReference" = $3
  `, [ctx.workspaceId, ctx.opportunityId, source.sourceReference]);
  if (existing && (existing.sourceText !== source.sourceText || existing.occurredOn !== source.occurredOn)) {
    throw new AppError(409, '此来源记录号已用于另一份纪要');
  }
  return existing;
}

export async function submitMinutes(db: DbExecutor, ctx: Context, source: SuggestionSource) {
  const deal = await authorizedDeal(db, ctx);
  if (!deal.companyId) throw AppError.badRequest('请先将商机关联到客户公司');
  if (source.occurredOn > workspaceBusinessDate(ctx.timeZone)) throw AppError.badRequest('纪要日期不能晚于业务当天');
  const duplicate = await existingSource(db, ctx, source);
  if (duplicate) return { suggestion: duplicate, created: false };

  const proposal = await proposeMinutes(source);
  return withTransaction(db, async (em) => {
    const actor = await requireLifecycleActor(em, ctx.workspaceId, ctx.actorId);
    const updatedDeal = await authorizedDeal(em, ctx, true);
    if (updatedDeal.companyId !== deal.companyId) throw new AppError(409, '商机关联客户已变更，请重新提交纪要');
    const retry = await existingSource(em, ctx, source);
    if (retry) return { suggestion: retry, created: false };
    const current = await currentDiscovery(em, ctx);
    const status = proposal.clarification ? 'clarification' : 'pending';
    const [suggestion] = await rawQuery<MinutesSuggestion[]>(em, `
      INSERT INTO public.ai_suggestions ("workspaceId", "opportunityId", "companyId", "sourceReference",
        "occurredOn", "sourceText", "submittedBy", mode, status, "targetRevision", "beforeValues", changes, clarification)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING ${readColumns}
    `, [ctx.workspaceId, deal.id, deal.companyId, source.sourceReference, source.occurredOn, source.sourceText, actor,
      source.mode, status, current?.revision ?? 0, beforeValues(current), JSON.stringify(proposal.changes), proposal.clarification]);
    return { suggestion, created: true };
  });
}

async function applyProposal(
  em: EntityManager, ctx: Context, suggestion: MinutesSuggestion, current: DealDiscovery | null,
) {
  if (suggestion.status !== 'pending') throw new AppError(409, '请先修订并核对原文引用');
  if (suggestion.targetRevision !== (current?.revision ?? 0)) {
    throw new AppError(409, '商机信息已有更新，请重新核对并修订建议');
  }
  const next = Object.fromEntries(suggestion.changes.map(({ field, after }) => [field, after]));
  const requirement = suggestion.changes.find(({ field }) => field === 'requirement');
  const dto = discoverySchema.parse({
    revision: current?.revision ?? 0,
    requirement: requirement?.after ?? current?.requirement,
    sourceReference: requirement ? suggestion.sourceReference : current?.sourceReference,
    sourceExcerpt: requirement?.quote ?? current?.sourceExcerpt,
    nextDecision: next.nextDecision ?? current?.nextDecision,
    nextDecisionOn: current?.nextDecisionOn,
    pilotMode: current?.pilotMode ?? 'undecided',
    pilotScope: current?.pilotScope,
    pilotCriteria: current?.pilotCriteria,
    pilotResult: current?.pilotResult,
    pilotReason: current?.pilotReason,
  });
  return saveDiscovery(em, ctx, ctx.opportunityId, dto);
}

async function existingEvent(
  em: EntityManager, ctx: Context, suggestionId: string, eventId: string, decision: SuggestionDecision,
) {
  const [event] = await rawQuery<{ matches: boolean; result: Outcome }[]>(em, `
    SELECT ("suggestionId" = $3 AND "actorId" = $4 AND input = $5::jsonb) AS matches, result
    FROM public.ai_suggestion_events WHERE "workspaceId" = $1 AND "eventId" = $2
  `, [ctx.workspaceId, eventId, suggestionId, ctx.actorId, decision]);
  if (event && !event.matches) throw new AppError(409, '该回放事件编号已用于其他操作');
  return event?.result;
}

export function decideMinutesSuggestion(
  db: DbExecutor, ctx: Context, id: string, decision: SuggestionDecision, replayEventId?: string,
) {
  if (replayEventId && !isLocalDevelopment()) throw AppError.notFound('本地模拟回放未启用');
  return withTransaction(db, async (em) => {
    const actor = await requireLifecycleActor(em, ctx.workspaceId, ctx.actorId);
    await authorizedDeal(em, ctx, true);
    const suggestion = await requiredSuggestion(em, ctx, id);
    if (replayEventId) {
      const repeat = await existingEvent(em, ctx, id, replayEventId, decision);
      if (repeat) return repeat;
    }
    if (suggestion.revision !== decision.revision) throw new AppError(409, '此卡片版本已过期，请打开最新建议');
    if (suggestion.status === 'approved' || suggestion.status === 'rejected') {
      throw new AppError(409, '此建议已处理');
    }
    const current = await currentDiscovery(em, ctx);
    const revision = suggestion.revision + 1;
    const result: Outcome = { id, revision, status: 'pending' };
    const key = [ctx.workspaceId, id, revision];
    if (decision.action === 'revise') {
      if (!sourceBacked(suggestion.sourceText, decision.changes)) throw AppError.badRequest('引用必须逐字出现在已提交的纪要原文中');
      await em.query(`
        UPDATE public.ai_suggestions SET revision = $3, status = 'pending', changes = $4, clarification = NULL,
          "targetRevision" = $5, "beforeValues" = $6 WHERE "workspaceId" = $1 AND id = $2
      `, [...key, JSON.stringify(decision.changes), current?.revision ?? 0, beforeValues(current)]);
    } else {
      result.status = decision.action === 'approve' ? 'approved' : 'rejected';
      if (decision.action === 'approve') result.discoveryRevision = (await applyProposal(em, ctx, suggestion, current)).revision;
      await em.query(`
        UPDATE public.ai_suggestions SET revision = $3, status = $4 WHERE "workspaceId" = $1 AND id = $2
      `, [...key, result.status]);
    }
    const { status, targetRevision, beforeValues: before, changes, clarification } = suggestion;
    await em.query(`
      INSERT INTO public.ai_suggestion_events ("workspaceId", "suggestionId", "eventId", channel, "actorId", actor, input, result, "priorState")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [ctx.workspaceId, id, replayEventId ?? null, replayEventId ? 'feishu_simulation' : 'web',
      ctx.actorId, actor, decision, result,
      { revision: suggestion.revision, targetRevision, status, beforeValues: before, changes, clarification }]);
    return result;
  }).catch((error: unknown) => {
    if (isConstraintError(error, '23505', 'UQ_ai_suggestion_events_workspace_event')) {
      throw new AppError(409, '该回放事件编号已用于其他操作');
    }
    throw error;
  });
}
