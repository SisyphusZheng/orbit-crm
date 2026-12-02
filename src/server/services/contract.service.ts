import type { EntityManager } from 'typeorm';
import { isConstraintError } from '../db/constraint-error';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import {
  contractBusinessDay,
  contractStatus,
  invalidContractTerm,
  signingIssue,
  type CONTRACT_SORT_FIELDS,
  type ContractDraftInput,
  type ContractSignInput,
  type ContractUpdateInput,
} from '../domain/contract';
import { Contract } from '../entities/contract';
import { Opportunity } from '../entities/opportunity';
import { AppError } from '../errors';
import { getTermApproval } from './contract-approval.service';
import { salesLinkForOpportunity, salesPipelineStage } from './contract-sales-store';
import { renewalLeadDays, shiftBusinessDay } from '../domain/lifecycle-sales';
import { requireLifecycleActor } from './lifecycle-actor';
import { updateOpportunity } from './opportunity.service';
import { requireTargetInWorkspace } from './tenant';

interface ListParams {
  companyId?: string;
  renewalDue?: '1';
  search?: string;
  sortBy?: (typeof CONTRACT_SORT_FIELDS)[number];
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

function contractQuery(db: DbExecutor, workspaceId: string) {
  return repository(db, Contract).createQueryBuilder('contract')
    .leftJoin('contract.company', 'company')
    .leftJoin('contract.opportunity', 'opportunity')
    .addSelect(['company.id', 'company.name', 'opportunity.id', 'opportunity.name'])
    .where('contract.workspaceId = :workspaceId', { workspaceId });
}

function contractSummary(contract: Contract, today: string) {
  const { id, number, name, company, opportunity, annualFee, startsOn, endsOn, createdAt } = contract;
  return { id, number, name, company, opportunity, annualFee, startsOn, endsOn, createdAt, status: contractStatus(contract, today) };
}

export async function listContracts(db: DbExecutor, workspaceId: string, params: ListParams, today = contractBusinessDay()) {
  const query = contractQuery(db, workspaceId);
  if (params.companyId) query.andWhere('contract.companyId = :companyId', { companyId: params.companyId });
  if (params.renewalDue) {
    query.andWhere(`
      contract."signedOn" <= :today AND contract."endsOn" <= :maxEnd AND NOT EXISTS (
        SELECT 1 FROM public.contract_sales sale WHERE sale."workspaceId" = contract."workspaceId"
          AND sale."originalContractId" = contract.id AND sale.kind = 'renewal'
      )
    `, { today, maxEnd: shiftBusinessDay(today, renewalLeadDays) });
  }
  if (params.search) {
    query.andWhere('(contract.number ILIKE :search OR contract.name ILIKE :search OR company.name ILIKE :search)', {
      search: `%${params.search}%`,
    });
  }
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const order = params.order === 'asc' ? 'ASC' : 'DESC';
  const [items, total] = await query
    .orderBy(`contract.${params.sortBy ?? 'createdAt'}`, order, 'NULLS LAST')
    .addOrderBy('contract.id', order)
    .skip((page - 1) * pageSize)
    .take(pageSize)
    .getManyAndCount();
  return { items: items.map((item) => contractSummary(item, today)), total, page, pageSize };
}

export async function getContract(db: DbExecutor, workspaceId: string, id: string, today = contractBusinessDay()) {
  const contract = await contractQuery(db, workspaceId).andWhere('contract.id = :id', { id }).getOne();
  if (!contract) throw AppError.notFound('合同不存在');

  const { scope, signedOn, signingEvidence, signedById, revision } = contract;
  const approval = await getTermApproval(db, contract);
  const sale = await salesLinkForOpportunity(db, workspaceId, contract.opportunityId);
  return {
    ...contractSummary(contract, today), today, scope, signedOn, signingEvidence, signedById, revision,
    approval, saleDeclined: Boolean(sale?.declinedOn && sale.successorContractId === id),
    originalContractId: sale?.successorContractId === id ? sale.originalContractId : null,
  };
}

async function validateLinks(
  db: DbExecutor,
  workspaceId: string,
  { companyId, opportunityId }: Pick<ContractDraftInput, 'companyId' | 'opportunityId'>,
  ownContractId?: string,
) {
  await requireTargetInWorkspace(db, workspaceId, 'company', companyId);
  if (!opportunityId) return;
  const deal = await repository(db, Opportunity).findOneBy({ id: opportunityId, workspaceId });
  if (!deal) throw AppError.notFound('商机不存在');
  if (deal.companyId !== companyId) throw AppError.badRequest('关联商机必须属于所选客户公司');
  const sale = await salesLinkForOpportunity(db, workspaceId, opportunityId);
  if (sale && sale.successorContractId !== ownContractId) {
    throw new AppError(409, '续约或扩容合同请在原合同的履约页创建');
  }
}

function contractWriteError(error: unknown): never {
  if (isConstraintError(error, '23505', 'UQ_contracts_workspace_number')) {
    throw new AppError(409, '该合同编号已存在');
  }
  if (isConstraintError(error, '23503', 'FK_contracts_workspace_company') ||
      isConstraintError(error, '23503', 'FK_contracts_workspace_opportunity_company')) {
    throw new AppError(409, '客户或商机关联已变更，请重新选择');
  }
  throw error;
}

export async function createContract(db: DbExecutor, workspaceId: string, dto: ContractDraftInput) {
  return withTransaction(db, async (em) => {
    await validateLinks(em, workspaceId, dto);
    const repo = repository(em, Contract);
    const { id, revision } = await repo.save(repo.create({ ...dto, workspaceId }));
    return { id, revision };
  }).catch(contractWriteError);
}

async function changeDraft(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  revision: number,
  change: (em: EntityManager, contract: Contract) => void | Promise<void>,
  isReplay?: (contract: Contract) => boolean,
) {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Contract);
    const contract = await repo.findOne({
      where: { id, workspaceId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!contract) throw AppError.notFound('合同不存在');
    if (contract.signedOn) {
      if (isReplay?.(contract)) return { id: contract.id, revision: contract.revision };
      throw new AppError(409, '签署后的合同已锁定');
    }
    if (contract.revision !== revision) throw new AppError(409, '合同已更新，请重新打开后再操作');

    await change(em, contract);
    contract.revision += 1;
    const saved = await repo.save(contract);
    return { id: saved.id, revision: saved.revision };
  }).catch(contractWriteError);
}

export function updateContract(db: DbExecutor, workspaceId: string, id: string, dto: ContractUpdateInput) {
  const { revision, ...fields } = dto;
  return changeDraft(db, workspaceId, id, revision, async (em, contract) => {
    const next = { ...contract, ...fields };
    if (invalidContractTerm(next)) throw AppError.badRequest('到期日期不能早于生效日期');
    if ('companyId' in fields || 'opportunityId' in fields) await validateLinks(em, workspaceId, next, id);
    const sale = await salesLinkForOpportunity(em, workspaceId, contract.opportunityId);
    if (sale?.successorContractId === id) {
      if (sale.declinedOn) throw new AppError(409, '该周期已确认不续约');
      if (next.companyId !== contract.companyId || next.opportunityId !== contract.opportunityId) {
        throw new AppError(409, '续约或扩容合同必须保留原客户和商机关联');
      }
      if (sale.kind === 'renewal') {
        const original = await repository(em, Contract).findOneBy({ id: sale.originalContractId, workspaceId });
        if (!original?.endsOn || next.startsOn !== shiftBusinessDay(original.endsOn, 1)) {
          throw AppError.badRequest('续约生效日必须是原合同到期后的次日');
        }
      }
    }
    Object.assign(contract, fields);
  });
}

export function signContract(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  { revision, signedOn, signingEvidence }: ContractSignInput,
  actorId: string,
  today = contractBusinessDay(),
) {
  return changeDraft(db, workspaceId, id, revision, async (em, contract) => {
    const issue = signingIssue({ ...contract, signedOn }, today);
    if (issue) throw AppError.badRequest(issue);
    await requireLifecycleActor(em, workspaceId, actorId);
    let sale = await salesLinkForOpportunity(em, workspaceId, contract.opportunityId);
    if (sale) {
      await repository(em, Contract).findOne({
        where: { id: sale.originalContractId, workspaceId }, lock: { mode: 'pessimistic_write' },
      });
      sale = await salesLinkForOpportunity(em, workspaceId, contract.opportunityId);
      if (sale?.successorContractId !== contract.id || sale.declinedOn) {
        throw new AppError(409, '该商机无法登记签署');
      }
    }
    if (contract.opportunityId) {
      await repository(em, Opportunity).findOne({
        where: { id: contract.opportunityId, workspaceId }, lock: { mode: 'pessimistic_write' },
      });
    }
    const approval = await getTermApproval(em, contract);
    if (approval.required && !approval.current) throw new AppError(409, '请先批准当前版本的商业条款');

    Object.assign(contract, { signedOn, signingEvidence, signedById: actorId });
    if (sale && contract.opportunityId) {
      await updateOpportunity(em, workspaceId, contract.opportunityId, {
        stageId: await salesPipelineStage(em, workspaceId, 'won'),
      }, actorId, { lifecycleTransition: true });
    }
  }, (contract) => contract.revision === revision + 1 && contract.signedOn === signedOn &&
    contract.signingEvidence === signingEvidence && contract.signedById === actorId);
}
