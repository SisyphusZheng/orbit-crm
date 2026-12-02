import type { EntityManager } from 'typeorm';
import { rawQuery, withTransaction, type DbExecutor } from '../db/executor';
import { workspaceBusinessDate } from '../domain/workspace-clock';
import type { LifecycleActor } from '../domain/lifecycle';
import { signalState, type OperationsAction, type RiskKind } from '../domain/lifecycle-signals';
import { AppError } from '../errors';
import { getContract } from './contract.service';
import { canManage, canOperateContract, lockLifecycleContract, type LifecycleContext } from './delivery.service';
import { lockLifecycleActors } from './lifecycle-actor';

interface ScopeChange {
  id: string;
  reference: string;
  occurredOn: string;
  site: string;
  requestedScope: string;
  evidence: string;
  expansionId: string | null;
  expansionOpportunityId: string | null;
  expansionName: string | null;
  recordedBy: LifecycleActor;
}

interface UsageSignal {
  id: string;
  sourceType: 'manual' | 'fixture';
  sourceName: string;
  sourceRecord: string;
  observedAt: string;
  activeLines: number;
  evidence: string;
  recordedBy: LifecycleActor;
}

interface RiskFollowup {
  id: string;
  signalId: string;
  kind: RiskKind;
  owner: LifecycleActor;
  cause: string;
  nextStep: string;
  reviewOn: string;
  recordedBy: LifecycleActor;
  recordedAt: string;
  signal: Pick<UsageSignal, 'sourceType' | 'sourceName' | 'sourceRecord' | 'observedAt' | 'activeLines'>;
  review: { on: string; outcome: string; evidence: string; by: LifecycleActor } | null;
}

interface ProjectSource {
  site: string;
  implementerId: string;
  goLiveOn: string | null;
}

type ExpansionOption = { id: string; name: string; opportunityId: string };

function key(ctx: LifecycleContext) {
  return [ctx.workspaceId, ctx.contractId];
}

async function deliverySource(db: DbExecutor, ctx: LifecycleContext) {
  const [source] = await rawQuery<ProjectSource[]>(db, `
    SELECT h.input->>'site' AS site, h.input->>'implementerId' AS "implementerId", p."goLive"->>'on' AS "goLiveOn"
    FROM public.delivery_projects p JOIN public.contract_handoffs h ON h."workspaceId" = p."workspaceId"
       AND h."contractId" = p."contractId" AND h.version = p."handoffVersion"
    WHERE p."workspaceId" = $1 AND p."contractId" = $2
  `, key(ctx));
  return source ?? null;
}

function getScopeChanges(db: DbExecutor, ctx: LifecycleContext) {
  return rawQuery<ScopeChange[]>(db, `
    SELECT change.id, change.reference, change."occurredOn"::text, change.site, change."requestedScope", change.evidence,
           change."expansionId", sale."opportunityId" AS "expansionOpportunityId", o.name AS "expansionName", change."recordedBy"
    FROM public.contract_scope_changes change
    LEFT JOIN public.contract_sales sale ON sale."workspaceId" = change."workspaceId" AND sale.id = change."expansionId"
    LEFT JOIN public.opportunities o ON o."workspaceId" = sale."workspaceId" AND o.id = sale."opportunityId"
    WHERE change."workspaceId" = $1 AND change."contractId" = $2 ORDER BY change."recordedAt" DESC, change.id
  `, key(ctx));
}

function getExpansions(db: DbExecutor, ctx: LifecycleContext) {
  return rawQuery<ExpansionOption[]>(db, `
    SELECT s.id, o.name, s."opportunityId" FROM public.contract_sales s
    JOIN public.opportunities o ON o."workspaceId" = s."workspaceId" AND o.id = s."opportunityId"
    WHERE s."workspaceId" = $1 AND s."originalContractId" = $2 AND s.kind = 'expansion'
    ORDER BY o.name, s.id
  `, key(ctx));
}

async function getSignalSummaries(db: DbExecutor, ctx: LifecycleContext, now = new Date()) {
  const rows = await rawQuery<UsageSignal[]>(db, `
    WITH measurements AS (
      SELECT DISTINCT ON ("sourceType", "sourceName", "observedAt") id, "sourceType", "sourceName", "sourceRecord",
        "observedAt", "activeLines", evidence, "recordedBy"
      FROM public.delivery_usage_signals WHERE "workspaceId" = $1 AND "contractId" = $2
      ORDER BY "sourceType", "sourceName", "observedAt" DESC, "recordedAt" DESC, id
    ), ranked AS (
      SELECT *, row_number() OVER (PARTITION BY "sourceType", "sourceName" ORDER BY "observedAt" DESC) AS rank
      FROM measurements
    )
    SELECT id, "sourceType", "sourceName", "sourceRecord", "observedAt", "activeLines", evidence, "recordedBy"
    FROM ranked WHERE rank <= 2 ORDER BY "sourceType", "sourceName", rank
  `, key(ctx));
  const sources = new Map<string, UsageSignal[]>();
  for (const row of rows) {
    const source = JSON.stringify([row.sourceType, row.sourceName]);
    const observations = sources.get(source) ?? [];
    observations.push({ ...row, observedAt: new Date(row.observedAt).toISOString() });
    sources.set(source, observations);
  }
  return [...sources.values()].map(([latest, previous]) => ({
    latest,
    previous: previous ?? null,
    state: signalState(latest, previous?.activeLines ?? null, now),
  }));
}

function getRisks(db: DbExecutor, ctx: LifecycleContext) {
  return rawQuery<RiskFollowup[]>(db, `
    SELECT r.id, r."signalId", r.kind, r.owner, r.cause, r."nextStep", r."reviewOn"::text, r."recordedBy",
      r."recordedAt", r.review, jsonb_build_object('sourceType', s."sourceType", 'sourceName', s."sourceName",
        'sourceRecord', s."sourceRecord", 'observedAt', s."observedAt", 'activeLines', s."activeLines") AS signal
    FROM public.delivery_risk_followups r
    JOIN public.delivery_usage_signals s ON s."workspaceId" = r."workspaceId" AND s."contractId" = r."contractId"
      AND s.id = r."signalId"
    WHERE r."workspaceId" = $1 AND r."contractId" = $2
    ORDER BY r."recordedAt" DESC, r.id
  `, key(ctx));
}

function activeMembers(db: DbExecutor, workspaceId: string) {
  return rawQuery<LifecycleActor[]>(db, `
    SELECT p.id, COALESCE(p.name, p.email) AS name FROM public.memberships m JOIN public.profiles p ON p.id = m."userId"
    WHERE m."workspaceId" = $1 AND m."disabledAt" IS NULL ORDER BY name, id
  `, [workspaceId]);
}

export async function getOperations(db: DbExecutor, ctx: LifecycleContext) {
  const today = workspaceBusinessDate(ctx.timeZone);
  const contract = await getContract(db, ctx.workspaceId, ctx.contractId, today);
  const [source, scopeChanges, expansions, measurements, risks] = await Promise.all([
    deliverySource(db, ctx), getScopeChanges(db, ctx), getExpansions(db, ctx),
    getSignalSummaries(db, ctx), getRisks(db, ctx),
  ]);
  const canRecord = Boolean(contract.signedOn) && (
    source?.implementerId === ctx.actorId || await canOperateContract(db, ctx, contract.opportunity?.id ?? null)
  );
  const owners = canRecord && measurements.some(({ state }) => state !== 'current') ? await activeMembers(db, ctx.workspaceId) : [];
  return {
    source, scopeChanges, expansions, measurements, risks, owners, canRecord,
    actorId: ctx.actorId,
    canReviewAny: canManage(ctx.role),
    today,
  };
}

async function recordScope(
  em: EntityManager, ctx: LifecycleContext, actor: LifecycleActor,
  { reference, occurredOn, site, requestedScope, evidence }: Extract<OperationsAction, { action: 'scope_change' }>,
) {
  const [previous] = await rawQuery<ScopeChange[]>(em, `
    SELECT id, "occurredOn"::text, site, "requestedScope", evidence FROM public.contract_scope_changes
    WHERE "workspaceId" = $1 AND "contractId" = $2 AND reference = $3
  `, [...key(ctx), reference]);
  if (previous) {
    if (previous.occurredOn === occurredOn && previous.site === site && previous.requestedScope === requestedScope &&
        previous.evidence === evidence) return { id: previous.id };
    throw new AppError(409, '此变更编号已关联其他内容');
  }
  if (occurredOn > workspaceBusinessDate(ctx.timeZone)) throw AppError.badRequest('变更提出日期不能晚于业务当天');
  const [change] = await rawQuery<{ id: string }[]>(em, `
    INSERT INTO public.contract_scope_changes ("workspaceId", "contractId", reference, "occurredOn", site, "requestedScope", evidence, "recordedBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
  `, [...key(ctx), reference, occurredOn, site, requestedScope, evidence, actor]);
  return change;
}

async function linkExpansion(
  em: EntityManager, ctx: LifecycleContext, actor: LifecycleActor,
  { changeId, saleId }: Extract<OperationsAction, { action: 'link_expansion' }>,
) {
  const [change] = await rawQuery<Pick<ScopeChange, 'id' | 'expansionId'>[]>(em, `
    SELECT id, "expansionId" FROM public.contract_scope_changes
    WHERE "workspaceId" = $1 AND "contractId" = $2 AND id = $3
  `, [...key(ctx), changeId]);
  if (!change) throw AppError.notFound('未找到此合同的范围变更');
  if (change.expansionId === saleId) return { id: changeId };
  if (change.expansionId) throw new AppError(409, '此变更已关联独立扩容');
  if (!(await getExpansions(em, ctx)).some(({ id }) => id === saleId)) {
    throw AppError.badRequest('请选择从本合同创建的独立扩容商机');
  }
  await em.query(`
    UPDATE public.contract_scope_changes SET "expansionId" = $4, "linkedBy" = $5, "linkedAt" = now()
    WHERE "workspaceId" = $1 AND "contractId" = $2 AND id = $3
  `, [...key(ctx), changeId, saleId, actor]);
  return { id: changeId };
}

async function recordSignal(
  em: EntityManager, ctx: LifecycleContext, actor: LifecycleActor, source: ProjectSource | null,
  { sourceType, sourceName, sourceRecord, observedAt, activeLines, evidence }: Extract<OperationsAction, { action: 'record_signal' }>,
) {
  if (!source?.goLiveOn) throw new AppError(409, '请先登记实际上线');
  const observation = new Date(observedAt);
  if (observation > new Date() || workspaceBusinessDate(ctx.timeZone, observation) < source.goLiveOn) {
    throw AppError.badRequest('观测时间必须介于实际上线与当前时间之间');
  }
  const sameSource = [...key(ctx), sourceType, sourceName, sourceRecord];
  const [previous] = await rawQuery<UsageSignal[]>(em, `
    SELECT id, "observedAt", "activeLines", evidence FROM public.delivery_usage_signals
    WHERE "workspaceId" = $1 AND "contractId" = $2 AND "sourceType" = $3 AND "sourceName" = $4 AND "sourceRecord" = $5
  `, sameSource);
  if (previous) {
    if (new Date(previous.observedAt).getTime() === observation.getTime() && previous.activeLines === activeLines && previous.evidence === evidence) {
      return { id: previous.id };
    }
    throw new AppError(409, '同一来源记录号已有其他信号内容');
  }
  const [signal] = await rawQuery<{ id: string }[]>(em, `
    INSERT INTO public.delivery_usage_signals
       ("workspaceId", "contractId", "sourceType", "sourceName", "sourceRecord", "observedAt", "activeLines", evidence, "recordedBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id
  `, [...sameSource, observation.toISOString(), activeLines, evidence, actor]);
  return signal;
}

async function planFollowup(
  em: EntityManager, ctx: LifecycleContext, actor: LifecycleActor, owner: LifecycleActor,
  { signalId, kind, cause, nextStep, reviewOn }: Extract<OperationsAction, { action: 'plan_followup' }>,
) {
  const existing = (await getRisks(em, ctx)).find((risk) => risk.signalId === signalId && risk.kind === kind);
  if (existing) {
    if (existing.owner.id === owner.id && existing.cause === cause && existing.nextStep === nextStep &&
        existing.reviewOn === reviewOn) return { id: existing.id };
    throw new AppError(409, '该信号已有同类型的风险跟进');
  }
  const measurements = await getSignalSummaries(em, ctx);
  if (!measurements.some(({ latest, state }) => latest.id === signalId && state === kind)) {
    throw new AppError(409, '数据状态已更新，请刷新后查看');
  }
  if (reviewOn < workspaceBusinessDate(ctx.timeZone)) throw AppError.badRequest('复查日期不能早于业务当天');
  const [risk] = await rawQuery<{ id: string }[]>(em, `
    INSERT INTO public.delivery_risk_followups
      ("workspaceId", "contractId", "signalId", kind, owner, cause, "nextStep", "reviewOn", "recordedBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id
  `, [...key(ctx), signalId, kind, owner, cause, nextStep, reviewOn, actor]);
  return risk;
}

async function completeFollowup(
  em: EntityManager, ctx: LifecycleContext, actor: LifecycleActor,
  { riskId, evidence, outcome, reviewedOn }: Extract<OperationsAction, { action: 'complete_followup' }>,
) {
  const followup = (await getRisks(em, ctx)).find(({ id }) => id === riskId);
  if (!followup) throw AppError.notFound('未找到此合同的风险跟进');
  if (followup.owner.id !== actor.id && !canManage(ctx.role)) throw AppError.forbidden('请由风险负责人登记复查');
  if (followup.review) {
    if (followup.review.by.id === actor.id && followup.review.on === reviewedOn && followup.review.evidence === evidence &&
        followup.review.outcome === outcome) return { id: riskId };
    throw new AppError(409, '该风险已有复查记录');
  }
  if (reviewedOn < workspaceBusinessDate(ctx.timeZone, new Date(followup.recordedAt)) || reviewedOn > workspaceBusinessDate(ctx.timeZone)) {
    throw AppError.badRequest('复查日期必须介于跟进登记与业务当天之间');
  }
  await em.query(`
    UPDATE public.delivery_risk_followups SET review = $4 WHERE "workspaceId" = $1 AND "contractId" = $2 AND id = $3
  `, [...key(ctx), riskId, { on: reviewedOn, outcome, evidence, by: actor }]);
  return { id: riskId };
}

export function applyOperationsAction(db: DbExecutor, ctx: LifecycleContext, input: OperationsAction) {
  return withTransaction(db, async (em) => {
    const contract = await lockLifecycleContract(em, ctx);
    const ids = input.action === 'plan_followup' ? [ctx.actorId, input.ownerId] : [ctx.actorId];
    const members = await lockLifecycleActors(em, ctx.workspaceId, ids);
    const actor = members.find(({ id }) => id === ctx.actorId)!;
    if (input.action === 'complete_followup') return completeFollowup(em, ctx, actor, input);

    const source = await deliverySource(em, ctx);
    if (source?.implementerId !== ctx.actorId && !await canOperateContract(em, ctx, contract.opportunityId, true)) {
      throw AppError.forbidden('请由客户负责人、实施负责人或工作区管理员处理');
    }
    if (input.action === 'scope_change') return recordScope(em, ctx, actor, input);
    if (input.action === 'link_expansion') return linkExpansion(em, ctx, actor, input);
    if (input.action === 'record_signal') return recordSignal(em, ctx, actor, source, input);
    const owner = members.find(({ id }) => id === input.ownerId)!;
    return planFollowup(em, ctx, actor, owner, input);
  });
}
