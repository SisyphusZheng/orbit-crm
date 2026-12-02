import type { TargetType } from '../entities/note';
import { Task } from '../entities/task';
import { AppError } from '../errors';
import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import { taskDateFields, workspaceBusinessDate, type WorkspaceClock } from '../domain/workspace-clock';
import { logActivity } from './activity.service';
import { requireTargetInWorkspace } from './tenant';

export interface ListParams {
  status?: 'open' | 'done';
  targetType?: TargetType | null;
  targetId?: string | null;
  dueFrom?: string;
  dueBefore?: string;
  due?: 'today' | 'overdue';
  page?: number;
  pageSize?: number;
}

function taskDueDateSql(timeZoneParameter: string) {
  return `COALESCE(task."dueOn", timezone(${timeZoneParameter}, task."dueAt")::date)`;
}

function serializeTask(task: Task, timeZone?: string) {
  return {
    ...task,
    dueAt: task.dueOn ?? task.dueAt,
    dueDate: task.dueOn ?? (task.dueAt && timeZone ? workspaceBusinessDate(timeZone, task.dueAt) : null),
  };
}

export async function getTaskDueCounts(db: DbExecutor, workspaceId: string, clock: WorkspaceClock) {
  const localDay = taskDueDateSql('$2');
  const [row] = await rawQuery<{ openTasks: number; todayTasks: number; overdueTasks: number }[]>(db, `
    SELECT COUNT(*)::int AS "openTasks",
           COUNT(*) FILTER (WHERE ${localDay} = $3::date)::int AS "todayTasks",
           COUNT(*) FILTER (WHERE ${localDay} < $3::date)::int AS "overdueTasks"
    FROM tasks task WHERE task."workspaceId" = $1 AND task.status = 'open'
  `, [workspaceId, clock.timeZone, clock.businessDate]);
  return row;
}

export async function listTasks(db: DbExecutor, workspaceId: string, params: ListParams, clock: WorkspaceClock) {
  const qb = repository(db, Task).createQueryBuilder('task');

  const dueInstant = 'COALESCE(timezone(:timeZone, task."dueOn"::timestamp), task."dueAt")';
  const localDay = taskDueDateSql(':timeZone');
  qb.where('task.workspaceId = :workspaceId', { workspaceId }).setParameter('timeZone', clock.timeZone);
  if (params.dueFrom) qb.andWhere(`${dueInstant} >= :dueFrom`, { dueFrom: params.dueFrom });
  if (params.dueBefore) qb.andWhere(`${dueInstant} < :dueBefore`, { dueBefore: params.dueBefore });
  if (params.due) {
    const comparison = params.due === 'today' ? '=' : '<';
    qb.andWhere(`${localDay} ${comparison} CAST(:businessDate AS date)`, { businessDate: clock.businessDate });
  }
  if (params.status) qb.andWhere('task.status = :status', { status: params.status });
  if (params.targetType && params.targetId) {
    qb.andWhere('task.targetType = :targetType AND task.targetId = :targetId', {
      targetType: params.targetType,
      targetId: params.targetId,
    });
  }

  // 到期日升序、无到期日在最后，再按创建时间倒序
  qb.addSelect(dueInstant, 'due_instant').orderBy('due_instant', 'ASC', 'NULLS LAST')
    .addOrderBy('task.createdAt', 'DESC').addOrderBy('task.id', 'ASC');

  const page = params.page ?? 1;
  const pageSize = Math.min(params.pageSize ?? 50, 100);
  qb.skip((page - 1) * pageSize).take(pageSize);

  const [items, total] = await qb.getManyAndCount();
  return { items: items.map((task) => serializeTask(task, clock.timeZone)), total, page, pageSize, ...clock };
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
) {
  return withTransaction(db, async (em) => {
    if (input.targetType && input.targetId) {
      await requireTargetInWorkspace(em, workspaceId, input.targetType, input.targetId);
    }
    const repo = repository(em, Task);
    const task = await repo.save(repo.create({ ...input, ...taskDateFields(input.dueAt), workspaceId }));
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
    return serializeTask(task);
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
) {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Task);
    const task = await repo.findOneBy({ id, workspaceId });
    if (!task) throw AppError.notFound('任务不存在');

    const completedNow = task.status === 'open' && dto.status === 'done';
    const { dueAt, ...fields } = dto;
    Object.assign(task, fields);
    if (dueAt !== undefined) Object.assign(task, taskDateFields(dueAt));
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
    return serializeTask(saved);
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
