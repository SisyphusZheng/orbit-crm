import { personName } from '../../lib/types';
import { randomUUID } from 'node:crypto';
import { In } from 'typeorm';
import { Company } from '../entities/company';
import { Favorite } from '../entities/favorite';
import type { TargetType } from '../entities/note';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { AppError } from '../errors';
import { repository, type DbExecutor } from '../db/executor';
import { requireTargetInWorkspace } from './tenant';

/** 收藏列表按类型批量取回名称，避免逐条查询（N+1）；按工作区 + 用户过滤。 */
export async function listFavorites(db: DbExecutor, workspaceId: string, userId: string) {
  const favorites = await repository(db, Favorite).find({
    where: { workspaceId, userId },
    order: { createdAt: 'DESC' },
  });

  const idsByType = new Map<TargetType, string[]>();
  for (const fav of favorites) {
    const list = idsByType.get(fav.targetType) ?? [];
    list.push(fav.targetId);
    idsByType.set(fav.targetType, list);
  }

  const namesById = new Map<string, { name: string; subtitle: string | null }>();
  const companyIds = idsByType.get('company') ?? [];
  const personIds = idsByType.get('person') ?? [];
  const opportunityIds = idsByType.get('opportunity') ?? [];

  if (companyIds.length > 0) {
    const rows = await repository(db, Company).find({ where: { id: In(companyIds), workspaceId } });
    for (const row of rows) namesById.set(row.id, { name: row.name, subtitle: row.domain ?? null });
  }
  if (personIds.length > 0) {
    const rows = await repository(db, Person).find({ where: { id: In(personIds), workspaceId } });
    for (const row of rows) {
      namesById.set(row.id, {
        name: personName(row),
        subtitle: row.email ?? null,
      });
    }
  }
  if (opportunityIds.length > 0) {
    const rows = await repository(db, Opportunity).find({ where: { id: In(opportunityIds), workspaceId } });
    for (const row of rows) namesById.set(row.id, { name: row.name, subtitle: null });
  }

  return favorites.map((fav) => ({
    id: fav.id,
    targetType: fav.targetType,
    targetId: fav.targetId,
    ...(namesById.get(fav.targetId) ?? { name: '（已删除）', subtitle: null }),
  }));
}

/**
 * 幂等收藏：依赖 (userId,targetType,targetId) 唯一索引 + INSERT ON CONFLICT DO NOTHING，
 * 并发重复提交不会 500；目标必须属于当前工作区（跨租户 404）。
 */
export async function addFavorite(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
  targetType: TargetType,
  targetId: string,
) {
  const repo = repository(db, Favorite);
  const existing = await repo.findOneBy({ workspaceId, userId, targetType, targetId });
  if (existing) return existing;

  await requireTargetInWorkspace(db, workspaceId, targetType, targetId);
  await repo
    .createQueryBuilder()
    .insert()
    .values({ id: randomUUID(), workspaceId, userId, targetType, targetId })
    .orIgnore()
    .execute();
  const inserted = await repo.findOneBy({ workspaceId, userId, targetType, targetId });
  if (!inserted) throw new AppError(500, '收藏写入失败');
  return inserted;
}

export async function removeFavorite(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
  targetType: TargetType,
  targetId: string,
) {
  await repository(db, Favorite).delete({ workspaceId, userId, targetType, targetId });
}
