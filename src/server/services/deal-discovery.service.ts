import { repository, withTransaction, type DbExecutor } from '../db/executor';
import { needsPilotApproval, type DiscoveryInput, type ProcurementRoleInput } from '../domain/deal-discovery';
import { canManageLead } from '../domain/lead';
import type { WorkspaceRole } from '../domain/workspace-constants';
import { DealDiscovery } from '../entities/deal-discovery';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { ProcurementRole } from '../entities/procurement-role';
import { Profile } from '../entities/profile';
import { AppError } from '../errors';
import { logActivity } from './activity.service';

type Scope = { workspaceId: string; actorId: string; role: WorkspaceRole };

async function requireDeal(db: DbExecutor, scope: Scope, opportunityId: string, write = false) {
  const deal = await repository(db, Opportunity).findOne({
    where: { workspaceId: scope.workspaceId, id: opportunityId },
    ...(write ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!deal) throw AppError.notFound('商机不存在');
  if (write && deal.ownerId && !canManageLead(deal.ownerId, scope.actorId, scope.role)) {
    throw AppError.forbidden('需要商机负责人或工作区管理员权限');
  }
  return deal;
}

export async function getDiscovery(db: DbExecutor, scope: Scope, opportunityId: string) {
  const deal = await requireDeal(db, scope, opportunityId);
  const discovery = await repository(db, DealDiscovery).findOneBy({ workspaceId: scope.workspaceId, opportunityId });
  const approver = discovery?.pilotApprovedById
    ? await repository(db, Profile).findOneBy({ id: discovery.pilotApprovedById })
    : null;
  const roleAssignments = await repository(db, ProcurementRole).createQueryBuilder('assignment')
    .innerJoin(Person, 'person', 'person.id = assignment.personId AND person.workspaceId = assignment.workspaceId')
    .select('assignment.role', 'role')
    .addSelect('assignment.personId', 'personId')
    .addSelect('person.firstName', 'firstName')
    .addSelect('person.lastName', 'lastName')
    .where('assignment.workspaceId = :workspaceId AND assignment.opportunityId = :opportunityId', {
      workspaceId: scope.workspaceId, opportunityId,
    })
    .orderBy('person.firstName', 'ASC')
    .addOrderBy('assignment.role', 'ASC')
    .getRawMany<ProcurementRoleInput & { firstName: string; lastName: string | null }>();
  return {
    name: deal.name,
    companyId: deal.companyId,
    discovery,
    pilotApprovedBy: approver?.name ?? approver?.email ?? discovery?.pilotApprovedById ?? null,
    roleAssignments,
    canEdit: !deal.ownerId || canManageLead(deal.ownerId, scope.actorId, scope.role),
    canApprovePilot: scope.role === 'owner' || scope.role === 'admin',
  };
}

/** 调用方在工作区商机的阶段流转事务中取得了该商机的写锁。 */
export async function assertPilotReadyForWin(db: DbExecutor, workspaceId: string, opportunityId: string) {
  const discovery = await repository(db, DealDiscovery).findOne({
    where: { workspaceId, opportunityId },
    select: { pilotMode: true, pilotResult: true },
  });
  if (discovery?.pilotMode === 'required' && discovery.pilotResult !== 'passed') {
    throw new AppError(409, '赢单前请登记试点通过结论，或请工作区管理员登记授权例外');
  }
}

export function saveDiscovery(db: DbExecutor, scope: Scope, opportunityId: string, dto: DiscoveryInput) {
  return withTransaction(db, async (em) => {
    await requireDeal(em, scope, opportunityId, true);
    const repo = repository(em, DealDiscovery);
    const key = { workspaceId: scope.workspaceId, opportunityId };
    const existing = await repo.findOneBy(key);
    if (dto.revision !== (existing?.revision ?? 0)) {
      throw new AppError(409, '商机信息已更新，请重新加载');
    }

    const approval = needsPilotApproval(dto.pilotMode);
    const reasonChanged = existing?.pilotMode !== dto.pilotMode || existing?.pilotReason !== dto.pilotReason;
    if (reasonChanged && (approval || needsPilotApproval(existing?.pilotMode ?? 'undecided')) && scope.role === 'member') {
      throw AppError.forbidden('免试点和授权例外由工作区管理员登记');
    }

    const requiredPilot = dto.pilotMode === 'required';
    const record = repo.create({
      ...key,
      requirement: dto.requirement ?? null,
      sourceReference: dto.sourceReference ?? null,
      sourceExcerpt: dto.sourceExcerpt ?? null,
      nextDecision: dto.nextDecision ?? null,
      nextDecisionOn: dto.nextDecisionOn ?? null,
      pilotMode: dto.pilotMode,
      pilotScope: requiredPilot ? dto.pilotScope : null,
      pilotCriteria: requiredPilot ? dto.pilotCriteria : null,
      pilotResult: requiredPilot ? (dto.pilotResult ?? 'pending') : null,
      pilotReason: approval ? dto.pilotReason : null,
      pilotApprovedById: approval ? (reasonChanged ? scope.actorId : existing?.pilotApprovedById) : null,
      updatedById: scope.actorId,
      revision: dto.revision + 1,
    });
    await repo.save(record);
    await logActivity(em, {
      workspaceId: scope.workspaceId, actorId: scope.actorId, targetType: 'opportunity', targetId: opportunityId,
      type: 'updated', title: '更新客户需求、下一决策和试点', meta: { pilotMode: dto.pilotMode, revision: record.revision },
    });
    return { revision: record.revision };
  });
}

export function changeProcurementRole(
  db: DbExecutor,
  scope: Scope,
  opportunityId: string,
  input: ProcurementRoleInput,
  remove: boolean,
) {
  return withTransaction(db, async (em) => {
    await requireDeal(em, scope, opportunityId, true);
    const key = { ...input, workspaceId: scope.workspaceId, opportunityId };
    const repo = repository(em, ProcurementRole);
    if (remove) {
      const result = await repo.delete(key);
      return { changed: Boolean(result.affected) };
    }
    const person = await repository(em, Person).findOne({
      where: { id: input.personId, workspaceId: scope.workspaceId },
      lock: { mode: 'for_key_share' },
    });
    if (!person) throw AppError.notFound('联系人不存在');
    if (await repo.existsBy(key)) return { changed: false };
    await repo.insert(key);
    return { changed: true };
  });
}
