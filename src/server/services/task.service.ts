import type { TargetType } from '../entities/note';
import { Task } from '../entities/task';
import { AppError } from '../errors';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import { logActivity } from './activity.service';
import { requireTargetInWorkspace } from './tenant';

export interface ListParams {
  status?: 'open' | 'done';
  targetType?: TargetType | null;
  targetId?: string | null;
  dueFrom?: string;
  dueBefore?: string;
  page?: number;
  pageSize?: number;
}

export async function listTasks(db: DbExecutor, workspaceId: string, params: ListParams) {
  const qb = repository(db, Task).createQueryBuilder('task');

  qb.where('task.workspaceId = :workspaceId', { workspaceId });
  if (params.dueFrom) qb.andWhere('task.dueAt >= :dueFrom', { dueFrom: params.dueFrom });
  if (params.dueBefore) qb.andWhere('task.dueAt < :dueBefore', { dueBefore: params.dueBefore });
  if (params.status) qb.andWhere('task.status = :status', { status: params.status });
  if (params.targetType && params.targetId) {
    qb.andWhere('task.targetType = :targetType AND task.targetId = :targetId', {
      targetType: params.targetType,
      targetId: params.targetId,
    });
  }

  // 到期日升序、无到期日在最后，再按创建时间倒序
  qb.orderBy('task.dueAt', 'ASC', 'NULLS LAST').addOrderBy('task.createdAt', 'DESC').addOrderBy('task.id', 'ASC');

  const page = params.page ?? 1;
  const pageSize = Math.min(params.pageSize ?? 50, 100);
  qb.skip((page - 1) * pageSize).take(pageSize);

  const [items, total] = await qb.getManyAndCount();
  return { items, total, page, pageSize };
}

export async function createTask(
  db: DbExecutor,
  workspaceId: string,
  input: {
    title: string;
    body?: string | null;
    targetType?: TargetType | null;
    targetId?: string | null;
    dueAt?: string | null;
  },
  actorId: string,
): Promise<Task> {
  return withTransaction(db, async (em) => {
    if (input.targetType && input.targetId) {
      await requireTargetInWorkspace(em, workspaceId, input.targetType, input.targetId);
    }
    const repo = repository(em, Task);
    const task = await repo.save(repo.create({ ...input, workspaceId }));
    if (input.targetType && input.targetId) {
      await logActivity(em, {
        workspaceId,
        targetType: input.targetType,
        targetId: input.targetId,
        type: 'task_created',
        title: `新建任务「${task.title}」`,
        meta: { taskId: task.id },
        actorId,
      });
    }
    return task;
  });
}

/** 任务更新 DTO：dueAt 接受 YYYY-MM-DD / ISO 字符串，由 pg 驱动解析 */
export interface UpdateTaskDto {
  title?: string;
  body?: string | null;
  status?: 'open' | 'done';
  dueAt?: string | null;
}

export async function updateTask(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  dto: UpdateTaskDto,
  actorId: string,
): Promise<Task> {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Task);
    const task = await repo.findOneBy({ id, workspaceId });
    if (!task) throw AppError.notFound('任务不存在');

    const completedNow = task.status === 'open' && dto.status === 'done';
    Object.assign(task, dto);
    const saved = await repo.save(task);

    if (completedNow && saved.targetType && saved.targetId) {
      await logActivity(em, {
        workspaceId,
        targetType: saved.targetType,
        targetId: saved.targetId,
        type: 'task_completed',
        title: `完成任务「${saved.title}」`,
        meta: { taskId: saved.id },
        actorId,
      });
    }
    return saved;
  });
}

/** 删除任务：租户内按 id 查找（跨租户 404），与 deleted 审计同事务。 */
export async function deleteTask(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  actorId: string,
): Promise<void> {
  await withTransaction(db, async (em) => {
    const repo = repository(em, Task);
    const task = await repo.findOneBy({ id, workspaceId });
    if (!task) throw AppError.notFound('任务不存在');
    await repo.remove(task);
    if (task.targetType && task.targetId) {
      await logActivity(em, {
        workspaceId,
        targetType: task.targetType,
        targetId: task.targetId,
        type: 'deleted',
        title: `删除任务「${task.title}」`,
        meta: { taskId: task.id },
        actorId,
      });
    }
  });
}
