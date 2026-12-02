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
import { requireTargetInWorkspace } from './tenant';

interface ListParams {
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

export async function listContracts(db: DbExecutor, workspaceId: string, params: ListParams) {
  const query = contractQuery(db, workspaceId);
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
  const today = contractBusinessDay();
  return { items: items.map((item) => contractSummary(item, today)), total, page, pageSize };
}

export async function getContract(db: DbExecutor, workspaceId: string, id: string) {
  const contract = await contractQuery(db, workspaceId).andWhere('contract.id = :id', { id }).getOne();
  if (!contract) throw AppError.notFound('合同不存在');

  const { scope, signedOn, signingEvidence, signedById, revision } = contract;
  return { ...contractSummary(contract, contractBusinessDay()), scope, signedOn, signingEvidence, signedById, revision };
}

async function validateLinks(
  db: DbExecutor,
  workspaceId: string,
  { companyId, opportunityId }: Pick<ContractDraftInput, 'companyId' | 'opportunityId'>,
) {
  await requireTargetInWorkspace(db, workspaceId, 'company', companyId);
  if (!opportunityId) return;
  const deal = await repository(db, Opportunity).findOneBy({ id: opportunityId, workspaceId });
  if (!deal) throw AppError.notFound('商机不存在');
  if (deal.companyId !== companyId) throw AppError.badRequest('关联商机必须属于所选客户公司');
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
  change: (em: DbExecutor, contract: Contract) => void | Promise<void>,
) {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Contract);
    const contract = await repo.findOne({
      where: { id, workspaceId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!contract) throw AppError.notFound('合同不存在');
    if (contract.signedOn) throw new AppError(409, '签署后的合同已锁定');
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
    if ('companyId' in fields || 'opportunityId' in fields) await validateLinks(em, workspaceId, next);
    Object.assign(contract, fields);
  });
}

export function signContract(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  { revision, signedOn, signingEvidence }: ContractSignInput,
  actorId: string,
) {
  return changeDraft(db, workspaceId, id, revision, (_em, contract) => {
    const issue = signingIssue({ ...contract, signedOn }, contractBusinessDay());
    if (issue) throw AppError.badRequest(issue);
    Object.assign(contract, { signedOn, signingEvidence, signedById: actorId });
  });
}
