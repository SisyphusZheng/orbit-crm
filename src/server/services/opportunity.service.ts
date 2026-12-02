import type { DbExecutor } from '../db/executor';
import { repository, withTransaction } from '../db/executor';
import { DEFAULT_LOST_REASON, type LostReason } from '../domain/lost-reasons';
import { DealDiscovery } from '../entities/deal-discovery';
import { Email } from '../entities/email';
import { Favorite } from '../entities/favorite';
import { Lead } from '../entities/lead';
import { Note } from '../entities/note';
import { Opportunity } from '../entities/opportunity';
import { PipelineStage } from '../entities/pipeline-stage';
import { Task } from '../entities/task';
import { AppError } from '../errors';
import { logActivity } from './activity.service';
import { assertPilotReadyForWin } from './deal-discovery.service';
import { salesLinkForOpportunity } from './contract-sales-store';
import { requireTargetInWorkspace } from './tenant';

export const OPPORTUNITY_SORT_FIELDS = [
  'name',
  'amount',
  'expectedCloseDate',
  'createdAt',
  'updatedAt',
] as const;
export type OpportunitySortField = (typeof OPPORTUNITY_SORT_FIELDS)[number];

/** API 输入 DTO：字段允许显式置 null（清空字段） */
type Nullable<T> = { [K in keyof T]?: T[K] | null };

/** 服务端维护字段：不接受客户端直接写（由阶段流转逻辑计算） */
const MANAGED_FIELDS = new Set(['closedAt', 'stageEnteredAt', 'lostReason', 'workspaceId', 'ownerId']);

export interface ListParams {
  search?: string;
  stageId?: string | null;
  companyId?: string | null;
  contactId?: string | null;
  sortBy?: OpportunitySortField;
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export async function listOpportunities(
  db: DbExecutor,
  workspaceId: string,
  params: ListParams,
) {
  const qb = repository(db, Opportunity)
    .createQueryBuilder('opportunity')
    .leftJoinAndSelect('opportunity.stage', 'stage')
    .leftJoinAndSelect('opportunity.company', 'company')
    .leftJoinAndSelect('opportunity.contact', 'contact');

  qb.where('opportunity.workspaceId = :workspaceId', { workspaceId });
  if (params.stageId) qb.andWhere('opportunity.stageId = :stageId', { stageId: params.stageId });
  if (params.companyId) qb.andWhere('opportunity.companyId = :companyId', { companyId: params.companyId });
  if (params.contactId) qb.andWhere('opportunity.contactId = :contactId', { contactId: params.contactId });
  if (params.search) {
    qb.andWhere('(opportunity.name ILIKE :s OR company.name ILIKE :s)', { s: `%${params.search}%` });
  }

  const sortBy = params.sortBy ?? 'createdAt';
  const order = params.order === 'asc' ? 'ASC' : 'DESC';
  qb.orderBy(`opportunity.${sortBy}`, order).addOrderBy('opportunity.id', order);

  const page = params.page ?? 1;
  const pageSize = Math.min(params.pageSize ?? 100, 200);
  qb.skip((page - 1) * pageSize).take(pageSize);

  const [items, total] = await qb.getManyAndCount();
  return { items, total, page, pageSize };
}

export async function getOpportunity(
  db: DbExecutor,
  workspaceId: string,
  id: string,
) {
  const opportunity = await repository(db, Opportunity).findOne({
    where: { id, workspaceId },
    relations: { stage: true, company: true, contact: true, owner: true },
  });
  if (!opportunity) throw AppError.notFound('商机不存在');
  const sourceLead = await repository(db, Lead).findOne({
    where: { workspaceId, opportunityId: id },
    select: { id: true, title: true },
  });
  const discovery = await repository(db, DealDiscovery).findOne({
    where: { workspaceId, opportunityId: id },
    select: { nextDecision: true, nextDecisionOn: true },
  });
  return { ...opportunity, sourceLead, discovery };
}

async function requireStage(
  db: DbExecutor,
  workspaceId: string,
  stageId: string,
): Promise<PipelineStage> {
  const stage = await repository(db, PipelineStage).findOneBy({ id: stageId, workspaceId });
  if (!stage) throw AppError.badRequest('目标阶段不存在');
  return stage;
}

/** 终态字段：Won/Lost 记录 closedAt；Lost 记录 lostReason（缺省 other）；回到进行中则清空。 */
function terminalPatch(
  stage: PipelineStage,
  lostReason: LostReason | null | undefined,
  changedAt: Date,
): Pick<Opportunity, 'closedAt' | 'lostReason'> & { stageEnteredAt: Date } {
  const isTerminal = stage.isWon || stage.isLost;
  return {
    stageEnteredAt: changedAt,
    closedAt: isTerminal ? changedAt : null,
    lostReason: stage.isLost ? (lostReason ?? DEFAULT_LOST_REASON) : null,
  };
}

async function validateOpportunityLinks(
  db: DbExecutor,
  workspaceId: string,
  { companyId, contactId }: Pick<Nullable<Opportunity>, 'companyId' | 'contactId'>,
): Promise<void> {
  if (companyId != null) await requireTargetInWorkspace(db, workspaceId, 'company', companyId);
  if (contactId != null) await requireTargetInWorkspace(db, workspaceId, 'person', contactId);
}

export async function createOpportunity(
  db: DbExecutor,
  workspaceId: string,
  dto: Nullable<Opportunity> & { name: string; stageId: string },
  actorId: string,
): Promise<Opportunity> {
  return withTransaction(db, async (em) => {
    const stage = await requireStage(em, workspaceId, dto.stageId);
    await validateOpportunityLinks(em, workspaceId, dto);
    const now = new Date();
    const repo = repository(em, Opportunity);
    const opportunity = repo.create({
      ...(dto as Partial<Opportunity>),
      workspaceId,
      ...terminalPatch(stage, dto.lostReason, now),
    });
    const saved = await repo.save(opportunity);
    await logActivity(em, {
      workspaceId,
      targetType: 'opportunity',
      targetId: saved.id,
      type: 'created',
      title: `创建商机「${saved.name}」`,
      meta: {
        stageId: stage.id,
        stageName: stage.name,
        closedAt: saved.closedAt ? saved.closedAt.toISOString() : null,
      },
      actorId,
    });
    return saved;
  });
}

/**
 * 通用更新；阶段变化单独记 stage_changed 事件（看板拖拽的核心审计），
 * 并维护 stageEnteredAt / closedAt / lostReason 三个复盘字段。
 */
export async function updateOpportunity(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  dto: Nullable<Opportunity>,
  actorId: string,
  { lifecycleTransition = false }: { lifecycleTransition?: boolean } = {},
): Promise<Opportunity> {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Opportunity);
    const opportunity = await repo.createQueryBuilder('opportunity')
      .innerJoinAndSelect('opportunity.stage', 'stage')
      .where('opportunity.id = :id AND opportunity.workspaceId = :workspaceId', { id, workspaceId })
      .setLock('pessimistic_write', undefined, ['opportunity'])
      .getOne();
    if (!opportunity) throw AppError.notFound('商机不存在');
    await validateOpportunityLinks(em, workspaceId, dto);

    const previousStage = opportunity.stage;
    const nextStageId = dto.stageId ?? opportunity.stageId;
    const stageChanged = Boolean(dto.stageId && dto.stageId !== opportunity.stageId);
    let toStage: PipelineStage | null = null;
    if (stageChanged) toStage = await requireStage(em, workspaceId, nextStageId);
    const changesCompany = 'companyId' in dto && (dto.companyId ?? null) !== opportunity.companyId;
    const changesTerminalStage = stageChanged && (previousStage.isWon || previousStage.isLost || toStage?.isWon || toStage?.isLost);
    if (!lifecycleTransition && (changesCompany || changesTerminalStage || dto.lostReason != null) &&
        await salesLinkForOpportunity(em, workspaceId, id)) {
      throw new AppError(409, '续约或扩容的客户及成交结果请在原合同的履约页办理');
    }
    if (toStage?.isWon) await assertPilotReadyForWin(em, workspaceId, opportunity.id);

    const otherKeys = Object.keys(dto).filter(
      (key) =>
        !MANAGED_FIELDS.has(key) &&
        (key !== 'stageId' || stageChanged) &&
        (opportunity[key as keyof Opportunity] ?? null) !==
          ((dto as Record<string, unknown>)[key] ?? null),
    );

    const now = new Date();
    const patch = { ...(dto as Partial<Opportunity>) };
    if (stageChanged && toStage) {
      Object.assign(opportunity, terminalPatch(toStage, dto.lostReason, now));
      opportunity.stage = toStage;
      // 阶段流转时 lostReason 由 terminalPatch 计算，避免本字段覆盖终态逻辑
      delete patch.lostReason;
    } else if (dto.lostReason !== undefined) {
      opportunity.lostReason = dto.lostReason;
      delete patch.lostReason;
    }
    Object.assign(opportunity, patch);
    // 负责人由线索移交事务维护；通用编辑可能拿着较早读取的负责人。
    delete (opportunity as Partial<Opportunity>).ownerId;
    const saved = await repo.save(opportunity);

    if (stageChanged && toStage) {
      await logActivity(em, {
        workspaceId,
        targetType: 'opportunity',
        targetId: saved.id,
        type: 'stage_changed',
        title: `阶段：${previousStage.name} → ${toStage.name}`,
        meta: {
          fromStageId: previousStage.id,
          toStageId: toStage.id,
          lostReason: saved.lostReason ?? null,
          closedAt: saved.closedAt ? saved.closedAt.toISOString() : null,
        },
        actorId,
      });
    } else if (otherKeys.length > 0 || dto.lostReason !== undefined) {
      await logActivity(em, {
        workspaceId,
        targetType: 'opportunity',
        targetId: saved.id,
        type: 'updated',
        title: `更新商机「${saved.name}」`,
        meta: { fields: dto.lostReason !== undefined ? [...otherKeys, 'lostReason'] : otherKeys },
        actorId,
      });
    }

    // 保存后的实体不含更新后的关联，重载一次保证响应数据自洽
    const reloaded = await repo.findOne({
      where: { id: saved.id, workspaceId },
      relations: { stage: true, company: true, contact: true },
    });
    return reloaded ?? saved;
  });
}

/**
 * 删除：主体 + 多态关联（notes/tasks/favorites/emails）同一事务清理 + deleted 审计。
 * 调用方负责角色闸门（owner|admin）。
 */
export async function deleteOpportunity(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  actorId: string,
): Promise<void> {
  await withTransaction(db, async (em) => {
    const repo = repository(em, Opportunity);
    const opportunity = await repo.findOneBy({ id, workspaceId });
    if (!opportunity) throw AppError.notFound('商机不存在');

    // 事务内是同一个连接：级联 delete 顺序执行（pg 8.23 起同 client 并发 query 已弃用）
    const notes = await repository(em, Note).delete({ workspaceId, targetType: 'opportunity', targetId: id });
    const tasks = await repository(em, Task).delete({ workspaceId, targetType: 'opportunity', targetId: id });
    const favorites = await repository(em, Favorite).delete({ workspaceId, targetType: 'opportunity', targetId: id });
    const emails = await repository(em, Email).delete({ workspaceId, targetType: 'opportunity', targetId: id });
    await repo.remove(opportunity);
    await logActivity(em, {
      workspaceId,
      targetType: 'opportunity',
      targetId: id,
      type: 'deleted',
      title: `删除商机「${opportunity.name}」`,
      meta: {
        cascade: {
          notes: notes.affected ?? 0,
          tasks: tasks.affected ?? 0,
          favorites: favorites.affected ?? 0,
          emails: emails.affected ?? 0,
        },
      },
      actorId,
    });
  });
}

/** 看板拖拽专用：仅阶段流转 + 可选的输单原因（金额/归属等字段不在拖拽中变更） */
export async function moveOpportunity(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  stageId: string,
  actorId: string,
  lostReason?: LostReason | null,
): Promise<Opportunity> {
  return updateOpportunity(db, workspaceId, id, { stageId, lostReason }, actorId);
}
