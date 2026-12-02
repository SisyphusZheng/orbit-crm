import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import { contractBusinessDay, signingIssue, type ContractApprovalInput } from '../domain/contract';
import type { LifecycleActor } from '../domain/lifecycle';
import { Contract } from '../entities/contract';
import { Opportunity } from '../entities/opportunity';
import { AppError } from '../errors';
import { salesLinkForOpportunity } from './contract-sales-store';
import { requireLifecycleActor } from './lifecycle-actor';

interface ApprovalBasis {
  kind: 'original_annual_fee' | 'opportunity_forecast' | 'manual';
  amount: string | null;
  reason: 'discount' | 'changed_approved_terms' | 'manual';
}

interface TermApproval {
  revision: number;
  evidence: string;
  approvedBy: LifecycleActor;
  approvedAt: string;
  basis: ApprovalBasis;
}

export async function getTermApproval(db: DbExecutor, contract: Contract) {
  const [latest] = await rawQuery<TermApproval[]>(db, `
    SELECT revision, evidence, "approvedBy", "approvedAt", terms->'basis' AS basis FROM public.contract_term_approvals
    WHERE "workspaceId" = $1 AND "contractId" = $2 ORDER BY revision DESC LIMIT 1
  `, [contract.workspaceId, contract.id]);
  const revision = contract.signedOn ? contract.revision - 1 : contract.revision;
  const current = latest?.revision === revision ? latest : null;
  if (contract.signedOn) return { required: Boolean(current), current, previous: null, basis: current?.basis ?? null };

  const sale = await salesLinkForOpportunity(db, contract.workspaceId, contract.opportunityId);
  const deal = contract.opportunityId && sale?.kind !== 'renewal'
    ? await repository(db, Opportunity).findOne({
      where: { workspaceId: contract.workspaceId, id: contract.opportunityId }, select: { amount: true },
    })
    : null;
  const baseline = sale?.kind === 'renewal' ? sale.originalAnnualFee : deal?.amount;
  const hasDiscount = baseline != null && contract.annualFee !== null && Number(contract.annualFee) < Number(baseline);
  const basis: ApprovalBasis = {
    kind: sale?.kind === 'renewal' ? 'original_annual_fee' : baseline != null ? 'opportunity_forecast' : 'manual',
    amount: baseline != null ? String(baseline) : null,
    reason: hasDiscount ? 'discount' : latest ? 'changed_approved_terms' : 'manual',
  };
  return { required: Boolean(latest || hasDiscount), current, previous: current ? null : latest ?? null, basis };
}

export function approveContractTerms(
  db: DbExecutor, workspaceId: string, id: string, input: ContractApprovalInput, actorId: string, today = contractBusinessDay(),
) {
  return withTransaction(db, async (em) => {
    const contract = await repository(em, Contract).findOne({
      where: { id, workspaceId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!contract) throw AppError.notFound('合同不存在');
    if (contract.signedOn) throw new AppError(409, '签署后的合同已锁定');
    if (contract.revision !== input.revision) throw new AppError(409, '合同已更新，请查看当前条款版本');
    const sale = await salesLinkForOpportunity(em, workspaceId, contract.opportunityId);
    if (sale?.declinedOn) throw new AppError(409, '该周期已确认不续约');
    const { current, basis } = await getTermApproval(em, contract);
    if (current) {
      if (current.approvedBy.id === actorId && current.evidence === input.evidence) return current;
      throw new AppError(409, '此版本已有批准记录');
    }
    const issue = signingIssue({ ...contract, signedOn: today }, today);
    if (issue) throw AppError.badRequest('批准前请填写合同年费、范围及起止日期');

    const { number, name, companyId, opportunityId, annualFee, scope, startsOn, endsOn } = contract;
    const actor = await requireLifecycleActor(em, workspaceId, actorId);
    const [approved] = await rawQuery<TermApproval[]>(em, `
      INSERT INTO public.contract_term_approvals ("workspaceId", "contractId", revision, terms, evidence, "approvedBy")
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING revision, evidence, "approvedBy", "approvedAt", terms->'basis' AS basis
    `, [workspaceId, id, input.revision, { number, name, companyId, opportunityId, annualFee, scope, startsOn, endsOn, basis },
      input.evidence, actor]);
    return approved;
  });
}
