import { IsNull } from 'typeorm';
import { isConstraintError } from '../db/constraint-error';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import {
  canManageLead, leadStatus, parseLeadBatch, type LEAD_SORT_FIELDS, type LeadConvertInput, type LeadCreateInput,
  type LeadDispositionInput, type LeadStatus,
} from '../domain/lead';
import type { WorkspaceRole } from '../domain/workspace-constants';
import { Company } from '../entities/company';
import { Lead } from '../entities/lead';
import { Membership } from '../entities/membership';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { PipelineStage } from '../entities/pipeline-stage';
import { AppError } from '../errors';
import { logActivity } from './activity.service';
import { createCompany } from './company.service';
import { createOpportunity } from './opportunity.service';
import { createPerson } from './person.service';

type Actor = { id: string; role: WorkspaceRole };
type Context = { workspaceId: string; actor: Actor };
type ListParams = {
  status?: LeadStatus;
  search?: string;
  sortBy?: (typeof LEAD_SORT_FIELDS)[number];
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
};

function leadQuery(db: DbExecutor, workspaceId: string) {
  return repository(db, Lead).createQueryBuilder('lead')
    .leftJoin('lead.owner', 'owner')
    .leftJoin('lead.assignedBy', 'assignedBy')
    .leftJoin('lead.opportunity', 'opportunity')
    .addSelect([
      'owner.id', 'owner.name', 'owner.email', 'assignedBy.id', 'assignedBy.name',
      'assignedBy.email', 'opportunity.id', 'opportunity.name',
    ])
    .where('lead.workspaceId = :workspaceId', { workspaceId });
}

function summary(lead: Lead) {
  const { id, title, channel, sourceReference, companyName, owner, ownerId, opportunity, opportunityId, createdAt, reviewOn } = lead;
  return {
    id, title, channel, sourceReference, companyName, owner, ownerId, opportunity, createdAt, reviewOn,
    status: leadStatus(ownerId, opportunityId, reviewOn, lead.discardReason),
  };
}

const OPEN_LEAD = 'lead.discardReason IS NULL AND lead.reviewOn IS NULL AND lead.opportunityId IS NULL';
const STATUS_PREDICATE: Record<LeadStatus, string> = {
  unclaimed: `(${OPEN_LEAD} AND lead.ownerId IS NULL)`,
  claimed: `(${OPEN_LEAD} AND lead.ownerId IS NOT NULL)`,
  nurturing: 'lead.reviewOn IS NOT NULL',
  discarded: 'lead.discardReason IS NOT NULL',
  converted: 'lead.opportunityId IS NOT NULL',
};

export async function listLeads(db: DbExecutor, workspaceId: string, params: ListParams) {
  const query = leadQuery(db, workspaceId);
  // 列表仅展示摘要字段。
  query.select([
    'lead.id', 'lead.title', 'lead.channel', 'lead.sourceReference', 'lead.companyName',
    'lead.ownerId', 'lead.opportunityId', 'lead.createdAt', 'lead.updatedAt', 'lead.reviewOn', 'lead.discardReason',
    'owner.id', 'owner.name', 'owner.email', 'opportunity.id', 'opportunity.name',
  ]);
  if (params.status) query.andWhere(STATUS_PREDICATE[params.status]);
  if (params.search) {
    query.andWhere('(lead.title ILIKE :search OR lead.channel ILIKE :search OR lead.sourceReference ILIKE :search OR lead.companyName ILIKE :search)', {
      search: `%${params.search}%`,
    });
  }
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const order = params.order === 'asc' ? 'ASC' : 'DESC';
  const [items, total] = await query
    .orderBy(`lead.${params.sortBy ?? 'createdAt'}`, order)
    .addOrderBy('lead.id', order)
    .skip((page - 1) * pageSize)
    .take(pageSize)
    .getManyAndCount();
  return { items: items.map(summary), total, page, pageSize };
}

export async function getLead(db: DbExecutor, { workspaceId, actor }: Context, id: string) {
  const lead = await leadQuery(db, workspaceId).andWhere('lead.id = :id', { id }).getOne();
  if (!lead) throw AppError.notFound('线索不存在');
  const manage = canManageLead(lead.ownerId, actor.id, actor.role);
  const { sourceExcerpt, contactName, assignedBy, assignedAt, convertedAt, discardReason } = lead;
  return {
    ...summary(lead), sourceExcerpt, contactName, assignedBy, assignedAt, convertedAt, discardReason,
    canClaim: !lead.ownerId && !discardReason,
    canTransfer: manage,
    canConvert: Boolean(manage && lead.ownerId && !lead.opportunityId && !discardReason),
    canChangeDisposition: manage && !lead.opportunityId,
  };
}

export async function createLead(db: DbExecutor, { workspaceId, actor }: Context, dto: LeadCreateInput) {
  const repo = repository(db, Lead);
  const inserted = await repo.createQueryBuilder().insert()
    .values({ ...dto, workspaceId, createdById: actor.id })
    .orIgnore().returning('id').execute();
  const id = inserted.raw[0]?.id as string | undefined;
  if (id) return { id, created: true, sourceChanged: false };

  const existing = await repo.findOneBy({
    workspaceId, channel: dto.channel, sourceReference: dto.sourceReference,
  });
  if (!existing) throw new AppError(409, '线索已变更，请重试');
  return { id: existing.id, created: false, sourceChanged: existing.sourceExcerpt !== dto.sourceExcerpt };
}

export async function importLeads(db: DbExecutor, context: Context, text: string) {
  const parsed = parseLeadBatch(text);
  if (!parsed.length) throw AppError.badRequest('没有可导入的数据行');
  return withTransaction(db, async (em) => {
    const rows: { line: number; status: 'error' | 'created' | 'kept'; id?: string; message: string | null }[] = parsed
      .filter((row) => 'error' in row).map(({ line, error }) => ({ line, status: 'error', message: error }));
    // 不同批次可能包含相同来源；按稳定的来源键顺序取得唯一键，避免反序批次互锁。
    const valid = parsed.filter((row) => 'input' in row).map((row) => ({
      ...row, sourceKey: JSON.stringify([row.input.channel, row.input.sourceReference]),
    })).sort((left, right) => left.sourceKey < right.sourceKey ? -1 : left.sourceKey > right.sourceKey ? 1 : 0);
    for (const row of valid) {
      const { id, created, sourceChanged } = await createLead(em, context, row.input);
      rows.push({ line: row.line, id, status: created ? 'created' : 'kept',
        message: sourceChanged ? '该来源已登记，保留原先的客户原话。' : null });
    }
    return { rows: rows.sort((left, right) => left.line - right.line) };
  });
}

async function lockLead(db: DbExecutor, workspaceId: string, id: string) {
  const lead = await repository(db, Lead).findOne({
    where: { workspaceId, id },
    lock: { mode: 'pessimistic_write' },
  });
  if (!lead) throw AppError.notFound('线索不存在');
  return lead;
}

export function changeLeadDisposition(db: DbExecutor, { workspaceId, actor }: Context, id: string, dto: LeadDispositionInput) {
  return withTransaction(db, async (em) => {
    const lead = await lockLead(em, workspaceId, id);
    if (!canManageLead(lead.ownerId, actor.id, actor.role)) {
      throw AppError.forbidden('只有当前负责人或工作区管理员可以处理线索');
    }
    if (lead.opportunityId) throw new AppError(409, '已转化的线索不能更改培育状态');
    if (lead.discardReason && dto.action === 'nurture') throw new AppError(409, '请先恢复已淘汰的线索');
    const reviewOn = dto.action === 'nurture' ? dto.reviewOn : null;
    const discardReason = dto.action === 'discard' ? dto.reason : null;
    await repository(em, Lead).update({ workspaceId, id }, { reviewOn, discardReason });
    return { id, status: leadStatus(lead.ownerId, null, reviewOn, discardReason) };
  });
}

async function changeLeadOwner(db: DbExecutor, { workspaceId, actor }: Context, lead: Lead, ownerId: string) {
  if (lead.ownerId === ownerId) return { id: lead.id, ownerId };
  const previousOwnerId = lead.ownerId;
  await repository(db, Lead).update({ workspaceId, id: lead.id }, {
    ownerId, assignedById: actor.id, assignedAt: new Date(),
  });
  if (lead.opportunityId) {
    await repository(db, Opportunity).update({ workspaceId, id: lead.opportunityId }, { ownerId });
    await logActivity(db, {
      workspaceId, actorId: actor.id, targetType: 'opportunity', targetId: lead.opportunityId,
      type: 'updated', title: '线索及商机负责人移交', meta: { leadId: lead.id, previousOwnerId, ownerId },
    });
  }
  return { id: lead.id, ownerId };
}

async function lockAssignee(db: DbExecutor, workspaceId: string, userId: string) {
  const member = await repository(db, Membership).findOne({
    where: { workspaceId, userId, disabledAt: IsNull() },
    lock: { mode: 'pessimistic_read' },
  });
  if (!member) throw AppError.notFound('负责人不是当前工作区的有效成员');
}

export function claimLead(db: DbExecutor, context: Context, id: string) {
  return withTransaction(db, async (em) => {
    await lockAssignee(em, context.workspaceId, context.actor.id);
    const lead = await lockLead(em, context.workspaceId, id);
    if (lead.discardReason) throw new AppError(409, '请先恢复已淘汰的线索');
    if (lead.ownerId && lead.ownerId !== context.actor.id) throw new AppError(409, '该线索已有人认领');
    return changeLeadOwner(em, context, lead, context.actor.id);
  });
}

export function transferLead(db: DbExecutor, context: Context, id: string, ownerId: string) {
  return withTransaction(db, async (em) => {
    await lockAssignee(em, context.workspaceId, ownerId);
    const lead = await lockLead(em, context.workspaceId, id);
    if (!canManageLead(lead.ownerId, context.actor.id, context.actor.role)) {
      throw AppError.forbidden('只有当前负责人或工作区管理员可以移交线索');
    }
    return changeLeadOwner(em, context, lead, ownerId);
  });
}

async function conversionLinks(db: DbExecutor, { workspaceId, actor }: Context, dto: LeadConvertInput) {
  let companyId: string;
  if ('id' in dto.company) {
    companyId = dto.company.id;
    const company = await repository(db, Company).findOne({
      where: { id: companyId, workspaceId },
      lock: { mode: 'for_key_share' },
    });
    if (!company) throw AppError.notFound('公司不存在');
  } else {
    companyId = (await createCompany(db, workspaceId, dto.company, actor.id)).id;
  }

  const selection = dto.contact;
  if (!selection) return { companyId, contactId: null };
  if ('id' in selection) {
    const person = await repository(db, Person).findOne({
      where: { id: selection.id, workspaceId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!person) throw AppError.notFound('联系人不存在');
    if (person.companyId !== companyId) throw AppError.badRequest('所选联系人必须属于所选客户公司');
    return { companyId, contactId: person.id };
  }
  const person = await createPerson(db, workspaceId, { ...selection, companyId }, actor.id);
  return { companyId, contactId: person.id };
}

export function convertLead(db: DbExecutor, context: Context, id: string, dto: LeadConvertInput) {
  const { workspaceId, actor } = context;
  return withTransaction(db, async (em) => {
    const lead = await lockLead(em, workspaceId, id);
    if (!canManageLead(lead.ownerId, actor.id, actor.role)) {
      throw AppError.forbidden('只有当前负责人或工作区管理员可以转化线索');
    }
    if (lead.opportunityId) return { id, opportunityId: lead.opportunityId, created: false };
    if (lead.discardReason) throw new AppError(409, '请先恢复已淘汰的线索');
    if (!lead.ownerId) throw new AppError(409, '认领或指派线索后才可转化');

    const stage = await repository(em, PipelineStage).findOne({
      where: { workspaceId, isWon: false, isLost: false },
      order: { position: 'ASC', id: 'ASC' },
    });
    if (!stage) throw new AppError(409, '当前工作区没有可用的进行中商机阶段');

    const links = await conversionLinks(em, context, dto);
    const deal = await createOpportunity(em, workspaceId, {
      name: dto.name, ...links, stageId: stage.id, ownerId: lead.ownerId,
    }, actor.id);
    await repository(em, Lead).update({ workspaceId, id }, { opportunityId: deal.id, convertedAt: new Date(), reviewOn: null });
    await logActivity(em, {
      workspaceId, actorId: actor.id, targetType: 'opportunity', targetId: deal.id,
      type: 'created', title: '从来源线索转化', meta: { leadId: id, ownerId: lead.ownerId },
    });
    return { id, opportunityId: deal.id, created: true };
  }).catch((error: unknown) => {
    if (isConstraintError(error, '23503', 'FK_opportunities_workspace_company') ||
        isConstraintError(error, '23503', 'FK_opportunities_workspace_stage') ||
        isConstraintError(error, '23503', 'FK_opportunities_workspace_contact')) {
      throw new AppError(409, '客户、联系人或商机阶段已变更，请重新选择');
    }
    throw error;
  });
}
