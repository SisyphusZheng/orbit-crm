import { Activity, type ActivityType } from '../entities/activity';
import type { TargetType } from '../entities/note';
import { repository, type DbExecutor } from '../db/executor';

/** 统一事件写入：所有业务变更经由此函数进入时间线；调用方负责把它放进同一事务。 */
export async function logActivity(
  db: DbExecutor,
  input: {
    workspaceId: string;
    targetType: TargetType;
    targetId: string;
    type: ActivityType;
    title: string;
    meta?: Record<string, unknown> | null;
    actorId?: string | null;
  },
): Promise<Activity> {
  const repo = repository(db, Activity);
  const activity = repo.create({
    workspaceId: input.workspaceId,
    targetType: input.targetType,
    targetId: input.targetId,
    type: input.type,
    title: input.title,
    meta: input.meta ?? null,
    actorId: input.actorId ?? null,
  });
  return repo.save(activity);
}

/**
 * 记录详情页时间线：按时间倒序，默认取最近 100 条。
 * 按 workspaceId + 目标过滤：跨租户目标自然返回空列表（不泄漏目标是否存在）。
 */
export async function listActivities(
  db: DbExecutor,
  workspaceId: string,
  targetType: TargetType,
  targetId: string,
): Promise<Activity[]> {
  return repository(db, Activity)
    .createQueryBuilder('activity')
    .where(
      'activity.workspaceId = :workspaceId AND activity.targetType = :targetType AND activity.targetId = :targetId',
      { workspaceId, targetType, targetId },
    )
    .orderBy('activity.createdAt', 'DESC')
    .take(100)
    .getMany();
}
