import type { DbExecutor } from '../db/executor';
import { repository } from '../db/executor';
import { Company } from '../entities/company';
import type { TargetType } from '../entities/note';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { AppError } from '../errors';

/** 多态挂载目标 → 实体表 */
export const TARGET_ENTITIES = {
  company: Company,
  person: Person,
  opportunity: Opportunity,
} as const;

/**
 * 多态目标存在性 + 租户归属校验：跨租户的 targetId 一律 404（不区分「不存在」与「无权」）。
 */
export async function requireTargetInWorkspace(
  db: DbExecutor,
  workspaceId: string,
  targetType: TargetType,
  targetId: string,
): Promise<void> {
  const entity = TARGET_ENTITIES[targetType];
  const found = await repository(db, entity).findOneBy({ id: targetId, workspaceId } as never);
  if (!found) throw AppError.notFound('挂载目标不存在');
}
