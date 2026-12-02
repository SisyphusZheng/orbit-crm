import type { EntityManager } from 'typeorm';
import { isConstraintError } from '../db/constraint-error';
import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import { workspaceBusinessDate } from '../domain/workspace-clock';
import { renewalLeadDays, renewalWindowIsOpen, shiftBusinessDay, type SalesAction } from '../domain/lifecycle-sales';
import { Contract } from '../entities/contract';
import { Company } from '../entities/company';
import { AppError } from '../errors';
import { listContracts } from './contract.service';
import { readContractSales, salesPipelineStage, type ContractSale } from './contract-sales-store';
import { canOperateContract, contractSalesOwner, lockLifecycleContract, type LifecycleContext } from './delivery.service';
import { lockLifecycleActors, requireLifecycleActor } from './lifecycle-actor';
import { createOpportunity, updateOpportunity } from './opportunity.service';

export async function getAccountCommercial(db: DbExecutor, workspaceId: string, companyId: string, asOf: string) {
  const company = await repository(db, Company).findOne({
    where: { id: companyId, workspaceId }, select: { id: true, name: true },
  });
  if (!company) throw AppError.notFound('客户公司不存在');
  const sales = await readContractSales(db, workspaceId, companyId);
  const [amounts] = await rawQuery<{
    effectiveAnnualFee: string;
    expansionForecast: string;
    renewalReduction: string;
    churnAnnualFee: string;
  }[]>(db, `
    SELECT
        (SELECT COALESCE(SUM(c."annualFee"), 0)::numeric(20,2)::text
         FROM public.contracts c WHERE c."workspaceId" = $1 AND c."companyId" = $2
           AND c."signedOn" <= $3::date AND $3::date BETWEEN c."startsOn" AND c."endsOn") AS "effectiveAnnualFee",
        COALESCE(SUM(o.amount) FILTER (
          WHERE s.kind = 'expansion' AND s."declinedOn" IS NULL AND next."signedOn" IS NULL
            AND NOT p."isWon" AND NOT p."isLost"
        ), 0)::numeric(20,2)::text AS "expansionForecast",
        COALESCE(SUM(GREATEST(s."originalAnnualFee" - next."annualFee", 0)) FILTER (
          WHERE s.kind = 'renewal' AND next."signedOn" <= $3::date AND next."startsOn" <= $3::date
        ), 0)::numeric(20,2)::text AS "renewalReduction",
        COALESCE(SUM(s."originalAnnualFee") FILTER (
          WHERE s.kind = 'renewal' AND s."declinedOn" <= $3::date AND s."cycleEndsOn" < $3::date
        ), 0)::numeric(20,2)::text AS "churnAnnualFee"
    FROM public.contract_sales s
    JOIN public.opportunities o ON o.id = s."opportunityId" AND o."workspaceId" = s."workspaceId"
    JOIN public.pipeline_stages p ON p.id = o."stageId" AND p."workspaceId" = o."workspaceId"
    LEFT JOIN public.contracts next ON next.id = s."successorContractId" AND next."workspaceId" = s."workspaceId"
    WHERE s."workspaceId" = $1 AND s."companyId" = $2
  `, [workspaceId, companyId, asOf]);
  return { company, asOf, sales, ...amounts };
}

export async function getContractCommercial(db: DbExecutor, ctx: LifecycleContext, asOf: string) {
  const original = await repository(db, Contract).findOneBy({ id: ctx.contractId, workspaceId: ctx.workspaceId });
  if (!original) throw AppError.notFound('合同不存在');
  const today = workspaceBusinessDate(ctx.timeZone);
  const account = await getAccountCommercial(db, ctx.workspaceId, original.companyId, asOf);
  return {
    ...account,
    sales: account.sales.filter((sale) => sale.originalContractId === original.id),
    canManage: Boolean(original.signedOn) && await canOperateContract(db, ctx, original.opportunityId),
    renewalOpensOn: original.endsOn ? shiftBusinessDay(original.endsOn, -renewalLeadDays) : null,
    renewalStartsOn: original.endsOn ? shiftBusinessDay(original.endsOn, 1) : null,
    canGenerateRenewal: Boolean(original.endsOn && renewalWindowIsOpen(original.endsOn, today)),
    today,
  };
}

async function openSale(
  em: EntityManager,
  ctx: LifecycleContext,
  original: Contract,
  sales: ContractSale[],
  ownerId: string,
  input: Extract<SalesAction, { action: 'open_renewal' | 'open_expansion' }>,
) {
  const today = workspaceBusinessDate(ctx.timeZone);
  if (!original.endsOn || original.annualFee === null || !original.scope) throw new AppError(409, '原合同的签署条款缺失');
  const renewal = input.action === 'open_renewal';
  const existing = sales.find((sale) => renewal
    ? sale.kind === 'renewal'
    : sale.kind === 'expansion' && sale.site?.toLowerCase() === input.site.toLowerCase());
  if (existing) {
    if (!renewal && (existing.scope !== input.scope || Number(existing.amount) !== Number(input.amount) ||
        existing.expectedCloseDate !== input.expectedCloseDate)) {
      throw new AppError(409, '该厂区已有独立扩容商机，请在已有记录上修改');
    }
    return { id: existing.id, opportunityId: existing.opportunityId };
  }
  if (renewal && !renewalWindowIsOpen(original.endsOn, today)) {
    throw new AppError(409, `续约窗口将于 ${shiftBusinessDay(original.endsOn, -renewalLeadDays)} 打开`);
  }

  const actor = await requireLifecycleActor(em, ctx.workspaceId, ctx.actorId);
  const opportunity = await createOpportunity(em, ctx.workspaceId, {
    ownerId,
    stageId: await salesPipelineStage(em, ctx.workspaceId, 'open'),
    companyId: original.companyId,
    name: renewal ? `${original.name} · 续约` : `${input.site} · 独立扩容`,
    amount: Number(renewal ? original.annualFee : input.amount),
    expectedCloseDate: renewal ? original.endsOn : input.expectedCloseDate,
  }, ctx.actorId);
  const [sale] = await rawQuery<{ id: string }[]>(em, `
    INSERT INTO public.contract_sales ("workspaceId", "originalContractId", "companyId", "opportunityId",
      kind, "cycleEndsOn", "originalAnnualFee", site, scope, "createdBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING id
  `, [ctx.workspaceId, original.id, original.companyId, opportunity.id, renewal ? 'renewal' : 'expansion',
    original.endsOn, original.annualFee, renewal ? null : input.site, renewal ? original.scope : input.scope, actor]);
  return { id: sale.id, opportunityId: opportunity.id };
}

async function declineRenewal(
  em: EntityManager,
  ctx: LifecycleContext,
  sale: ContractSale,
  { on, evidence }: Extract<SalesAction, { action: 'decline_renewal' }>,
) {
  if (sale.kind !== 'renewal') throw AppError.badRequest('只有续约商机可以确认不续约');
  if (sale.successorSignedOn) throw new AppError(409, '续约合同已签署');
  if (sale.declinedOn) {
    if (sale.declinedOn === on && sale.declineEvidence === evidence && sale.declinedBy?.id === ctx.actorId) {
      return { id: sale.id, opportunityId: sale.opportunityId };
    }
    throw new AppError(409, '该周期已确认不续约');
  }
  if (on > workspaceBusinessDate(ctx.timeZone)) throw AppError.badRequest('不续约确认日期不能晚于业务当天');
  const actor = await requireLifecycleActor(em, ctx.workspaceId, ctx.actorId);
  await em.query(`
    UPDATE public.contract_sales
    SET "declinedOn" = $3, "declineEvidence" = $4, "declinedBy" = $5, "declinedAt" = now()
    WHERE "workspaceId" = $1 AND id = $2
  `, [ctx.workspaceId, sale.id, on, evidence, actor]);
  await updateOpportunity(em, ctx.workspaceId, sale.opportunityId, {
    stageId: await salesPipelineStage(em, ctx.workspaceId, 'lost'), lostReason: 'no_decision',
  }, ctx.actorId, { lifecycleTransition: true });
  return { id: sale.id, opportunityId: sale.opportunityId };
}

async function draftSale(
  em: EntityManager,
  ctx: LifecycleContext,
  sale: ContractSale,
  { number, name, annualFee, startsOn, endsOn, scope }: Extract<SalesAction, { action: 'draft_sale' }>,
) {
  const fields = { number, name, annualFee, startsOn, endsOn, scope };
  if (sale.declinedOn) throw new AppError(409, '该周期已确认不续约');
  if (sale.successorContractId) {
    const previous = await repository(em, Contract).findOneBy({ id: sale.successorContractId, workspaceId: ctx.workspaceId });
    if (previous && Object.entries(fields).every(([key, value]) =>
      key === 'annualFee' ? Number(value) === Number(previous.annualFee) : previous[key as keyof typeof fields] === value
    )) return { id: sale.id, contractId: previous.id };
    throw new AppError(409, '该商机已有合同，请打开已有草稿修改');
  }
  if (sale.kind === 'renewal' && fields.startsOn !== shiftBusinessDay(sale.cycleEndsOn, 1)) {
    throw AppError.badRequest('续约生效日必须是原合同到期后的次日');
  }
  const repo = repository(em, Contract);
  const draft = await repo.save(repo.create({ ...fields, workspaceId: ctx.workspaceId,
    companyId: sale.companyId, opportunityId: sale.opportunityId,
  }));
  await em.query(`
    UPDATE public.contract_sales SET "successorContractId" = $3 WHERE "workspaceId" = $1 AND id = $2
  `, [ctx.workspaceId, sale.id, draft.id]);
  return { id: sale.id, contractId: draft.id };
}

export function applySalesAction(db: DbExecutor, ctx: LifecycleContext, input: SalesAction) {
  return withTransaction(db, async (em) => {
    const original = await lockLifecycleContract(em, ctx);
    const ownerId = await contractSalesOwner(em, ctx.workspaceId, original.opportunityId) ?? ctx.actorId;
    const opensSale = input.action === 'open_renewal' || input.action === 'open_expansion';
    await lockLifecycleActors(em, ctx.workspaceId, opensSale ? [ctx.actorId, ownerId] : [ctx.actorId]);
    if (!await canOperateContract(em, ctx, original.opportunityId, true)) {
      throw AppError.forbidden('请由原商机负责人或工作区管理员处理续约或扩容');
    }
    const sales = (await readContractSales(em, ctx.workspaceId, original.companyId))
      .filter((sale) => sale.originalContractId === original.id);
    if (opensSale) return openSale(em, ctx, original, sales, ownerId, input);
    const sale = sales.find(({ id }) => id === input.saleId);
    if (!sale) throw AppError.notFound('原合同未找到该续约或扩容商机');
    return input.action === 'draft_sale' ? draftSale(em, ctx, sale, input) : declineRenewal(em, ctx, sale, input);
  }).catch((error: unknown) => {
    if (isConstraintError(error, '23505', 'UQ_contracts_workspace_number')) {
      throw new AppError(409, '该合同编号已存在');
    }
    throw error;
  });
}

const renewalBatchSize = 30;

export async function backfillRenewals(
  db: DbExecutor,
  ctx: Omit<LifecycleContext, 'contractId'>,
  filter: { companyId?: string; search?: string },
) {
  const criteria = { ...filter, renewalDue: '1', pageSize: renewalBatchSize, sortBy: 'endsOn', order: 'asc' } as const;
  const today = workspaceBusinessDate(ctx.timeZone);
  const due = await listContracts(db, ctx.workspaceId, criteria, today);
  const results = [];
  for (const contract of due.items) {
    const result = await applySalesAction(db, { ...ctx, contractId: contract.id }, { action: 'open_renewal' });
    results.push({ contractId: contract.id, ...result });
  }
  const remaining = await listContracts(db, ctx.workspaceId, criteria, today);
  return { results, remaining: remaining.total };
}
