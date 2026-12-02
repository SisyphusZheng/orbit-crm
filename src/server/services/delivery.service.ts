import type { EntityManager } from 'typeorm';
import { personName } from '../../lib/types';
import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import { CONTRACT_SIGN_ROLES } from '../domain/contract';
import {
  milestoneIssue,
  type DeliveryAction,
  type DeliveryProject,
  type HandoffVersion,
  type LifecycleActor,
} from '../domain/lifecycle';
import { workspaceBusinessDate } from '../domain/workspace-clock';
import type { WorkspaceRole } from '../domain/workspace-constants';
import { Contract } from '../entities/contract';
import { Person } from '../entities/person';
import { AppError } from '../errors';
import { getContract } from './contract.service';
import { lockLifecycleActors, requireLifecycleActor } from './lifecycle-actor';

export interface LifecycleContext {
  workspaceId: string;
  timeZone: string;
  contractId: string;
  actorId: string;
  role: WorkspaceRole;
}

function scope({ workspaceId, contractId }: LifecycleContext) {
  return [workspaceId, contractId];
}

async function handoffs(db: DbExecutor, ctx: LifecycleContext, latestOnly = false) {
  return rawQuery<HandoffVersion[]>(db, `
    SELECT version, input, "contractScope", "contractSigningEvidence", "acceptanceContactName",
           "implementerName", "submittedAt", "submittedBy", decision, feedback, "decidedAt", "decidedBy"
    FROM public.contract_handoffs WHERE "workspaceId" = $1 AND "contractId" = $2
    ORDER BY version DESC ${latestOnly ? 'LIMIT 1' : ''}
  `, scope(ctx));
}

async function projectFor(db: DbExecutor, ctx: LifecycleContext) {
  const [project] = await rawQuery<DeliveryProject[]>(db, `
    SELECT id, "handoffVersion", "goLive", acceptance, "valueReview" FROM public.delivery_projects
    WHERE "workspaceId" = $1 AND "contractId" = $2
  `, scope(ctx));
  return project ?? null;
}

export function canManage(role: WorkspaceRole) {
  return CONTRACT_SIGN_ROLES.some((allowed) => allowed === role);
}

export async function contractSalesOwner(
  db: DbExecutor, workspaceId: string, opportunityId: string | null, lockOpportunity = false,
) {
  if (!opportunityId) return null;
  const [owner] = await rawQuery<{ id: string }[]>(db, `
    SELECT m."userId" AS id FROM public.opportunities o
    JOIN public.memberships m ON m."workspaceId" = o."workspaceId" AND m."userId"::text = to_jsonb(o)->>'ownerId'
    WHERE o."workspaceId" = $1 AND o.id = $2 AND m."disabledAt" IS NULL
    ${lockOpportunity ? 'FOR SHARE OF o' : ''}
  `, [workspaceId, opportunityId]);
  return owner?.id ?? null;
}

export async function canOperateContract(db: DbExecutor, ctx: LifecycleContext, opportunityId: string | null, lockOpportunity = false) {
  return canManage(ctx.role) || await contractSalesOwner(db, ctx.workspaceId, opportunityId, lockOpportunity) === ctx.actorId;
}

export async function getDelivery(db: DbExecutor, ctx: LifecycleContext) {
  const today = workspaceBusinessDate(ctx.timeZone);
  const contract = await getContract(db, ctx.workspaceId, ctx.contractId, today);
  const [versions, project] = await Promise.all([handoffs(db, ctx), projectFor(db, ctx)]);
  const latest = versions[0];
  const canSubmit = Boolean(contract.signedOn) && (!latest || latest.decision === 'returned') &&
    await canOperateContract(db, ctx, contract.opportunity?.id ?? null);
  const [implementers, contacts] = canSubmit
    ? await Promise.all([
      rawQuery<LifecycleActor[]>(db, `
        SELECT p.id, COALESCE(p.name, p.email) AS name
        FROM public.memberships m JOIN public.profiles p ON p.id = m."userId"
        WHERE m."workspaceId" = $1 AND m."disabledAt" IS NULL ORDER BY name, id
      `, [ctx.workspaceId]),
      repository(db, Person).find({
        where: { workspaceId: ctx.workspaceId, companyId: contract.company.id },
        select: { id: true, firstName: true, lastName: true },
        order: { lastName: 'ASC', firstName: 'ASC', id: 'ASC' },
      }).then((people) => people.map((person) => ({ id: person.id, name: personName(person) }))),
    ])
    : [[], []];
  return {
    contract, versions, project, implementers, contacts,
    today,
    canSubmit,
    canDecide: Boolean(latest && !latest.decision && latest.input.implementerId === ctx.actorId),
    canRecordMilestone: Boolean(project && latest?.input.implementerId === ctx.actorId),
    canRecordValueReview: Boolean(project?.acceptance && (canManage(ctx.role) || latest?.input.implementerId === ctx.actorId)),
  };
}

export async function lockLifecycleContract(em: EntityManager, ctx: LifecycleContext) {
  const contract = await repository(em, Contract).findOne({
    where: { workspaceId: ctx.workspaceId, id: ctx.contractId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!contract) throw AppError.notFound('合同不存在');
  if (!contract.signedOn) throw new AppError(409, '请先登记合同签署');
  return contract;
}

function sameSubmission(previous: HandoffVersion, input: HandoffVersion['input']) {
  return Object.entries(input).every(([key, value]) => previous.input[key as keyof typeof input] === value);
}

async function submitHandoff(
  em: EntityManager,
  ctx: LifecycleContext,
  contract: Contract,
  latest: HandoffVersion | undefined,
  delivery: Extract<DeliveryAction, { action: 'submit' }>,
) {
  const expectedVersion = delivery.expectedVersion;
  const { implementerId, acceptanceContactId, site, includedScope, excludedScope, plannedGoLiveOn, scheduleBasis, openQuestions } = delivery;
  const input = { implementerId, acceptanceContactId, site, includedScope, excludedScope, plannedGoLiveOn, scheduleBasis, openQuestions };
  const participants = await lockLifecycleActors(em, ctx.workspaceId, [ctx.actorId, implementerId]);
  if (!await canOperateContract(em, ctx, contract.opportunityId, true)) {
    throw AppError.forbidden('请由原商机负责人或工作区管理员提交交接');
  }
  const actor = participants.find(({ id }) => id === ctx.actorId)!;
  const implementer = participants.find(({ id }) => id === implementerId)!;
  if (latest?.version === expectedVersion + 1 && latest.submittedBy.id === actor.id && sameSubmission(latest, input)) {
    return { version: latest.version };
  }
  if (expectedVersion !== (latest?.version ?? 0)) throw new AppError(409, '交接版本已更新，请刷新后再操作');
  if (latest && latest.decision !== 'returned') throw new AppError(409, '交接已提交，请查看当前版本');

  const contact = await repository(em, Person).findOne({
    where: { workspaceId: ctx.workspaceId, companyId: contract.companyId, id: input.acceptanceContactId },
    lock: { mode: 'pessimistic_read' },
  });
  if (!contact) throw AppError.badRequest('验收人必须是合同客户的联系人');
  const version = expectedVersion + 1;
  await em.query(`
    INSERT INTO public.contract_handoffs
      ("workspaceId", "contractId", version, input, "contractScope", "contractSigningEvidence",
       "acceptanceContactName", "implementerName", "submittedBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `, [...scope(ctx), version, input, contract.scope, contract.signingEvidence, personName(contact), implementer.name, actor]);
  return { version };
}

async function decideHandoff(
  em: EntityManager,
  ctx: LifecycleContext,
  latest: HandoffVersion,
  actor: LifecycleActor,
  input: Extract<DeliveryAction, { action: 'accept' | 'return' }>,
) {
  if (latest.version !== input.version) throw new AppError(409, '交接版本已更新，请刷新后再操作');
  const decision = input.action === 'accept' ? 'accepted' : 'returned';
  const feedback = input.action === 'return' ? input.feedback : null;

  if (!latest.decision) {
    await em.query(`
      UPDATE public.contract_handoffs
      SET decision = $4, feedback = $5, "decidedBy" = $6, "decidedAt" = now()
      WHERE "workspaceId" = $1 AND "contractId" = $2 AND version = $3
    `, [...scope(ctx), latest.version, decision, feedback, actor]);
    if (decision === 'accepted') {
      await em.query(`
        INSERT INTO public.delivery_projects ("workspaceId", "contractId", "handoffVersion")
        VALUES ($1, $2, $3)
      `, [...scope(ctx), latest.version]);
    }
  } else if (latest.decision !== decision || latest.feedback !== feedback || latest.decidedBy?.id !== actor.id) {
    throw new AppError(409, '此交接已处理，请查看处理结果');
  }
  return { version: latest.version, projectId: (await projectFor(em, ctx))?.id ?? null };
}

async function recordMilestone(
  em: EntityManager,
  ctx: LifecycleContext,
  actor: LifecycleActor,
  input: Extract<DeliveryAction, { action: 'go_live' | 'customer_acceptance' }>,
) {
  const project = await projectFor(em, ctx);
  if (!project) throw new AppError(409, '请先接单创建项目');
  const previous = input.action === 'go_live' ? project.goLive : project.acceptance;
  if (previous) {
    if (previous.on !== input.on || previous.evidence !== input.evidence || previous.recordedBy.id !== actor.id) {
      throw new AppError(409, '该里程碑已有记录');
    }
    return { projectId: project.id };
  }

  const issue = milestoneIssue(input.action, input.on, workspaceBusinessDate(ctx.timeZone), project.goLive?.on ?? null);
  if (issue) throw AppError.badRequest(issue);
  const column = input.action === 'go_live' ? '"goLive"' : 'acceptance';
  await em.query(`
    UPDATE public.delivery_projects SET ${column} = $3
    WHERE "workspaceId" = $1 AND "contractId" = $2
  `, [...scope(ctx), {
    on: input.on, evidence: input.evidence, recordedBy: actor, recordedAt: new Date().toISOString(),
  }]);
  return { projectId: project.id };
}

async function recordValueReview(
  em: EntityManager,
  ctx: LifecycleContext,
  actor: LifecycleActor,
  { on, evidence, result, nextStep }: Extract<DeliveryAction, { action: 'value_review' }>,
) {
  const input = { on, evidence, result, nextStep };
  const project = await projectFor(em, ctx);
  if (!project?.acceptance) throw new AppError(409, '请先登记客户验收');
  const previous = project.valueReview;
  if (previous) {
    if (previous.recordedBy.id === actor.id && Object.entries(input).every(([key, value]) =>
      previous[key as keyof typeof input] === value,
    )) return { projectId: project.id };
    throw new AppError(409, '该项目已有价值回访记录');
  }
  if (input.on < project.acceptance.on || input.on > workspaceBusinessDate(ctx.timeZone)) {
    throw AppError.badRequest('回访日期必须介于客户验收与业务当天之间');
  }
  await em.query(`
    UPDATE public.delivery_projects SET "valueReview" = $3 WHERE "workspaceId" = $1 AND "contractId" = $2
  `, [...scope(ctx), { ...input, recordedBy: actor, recordedAt: new Date().toISOString() }]);
  return { projectId: project.id };
}

export function applyDeliveryAction(db: DbExecutor, ctx: LifecycleContext, input: DeliveryAction) {
  return withTransaction(db, async (em) => {
    const contract = await lockLifecycleContract(em, ctx);
    const [latest] = await handoffs(em, ctx, true);
    if (input.action === 'submit') return submitHandoff(em, ctx, contract, latest, input);
    const actor = await requireLifecycleActor(em, ctx.workspaceId, ctx.actorId);
    if (input.action === 'value_review' && (canManage(ctx.role) || latest?.input.implementerId === actor.id)) {
      return recordValueReview(em, ctx, actor, input);
    }
    if (!latest) throw new AppError(409, '请先提交交接');
    if (latest.input.implementerId !== actor.id) throw AppError.forbidden('请由该项目的实施负责人处理');
    if (input.action === 'accept' || input.action === 'return') return decideHandoff(em, ctx, latest, actor, input);
    if (input.action === 'value_review') throw AppError.forbidden('当前工作区角色无权登记价值回访');
    return recordMilestone(em, ctx, actor, input);
  });
}
