import { personName } from '../../lib/types';
import { Email } from '../entities/email';
import { Favorite } from '../entities/favorite';
import { Note } from '../entities/note';
import { Person } from '../entities/person';
import { Task } from '../entities/task';
import { AppError } from '../errors';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import { logActivity } from './activity.service';
import { requireTargetInWorkspace } from './tenant';

export const PERSON_SORT_FIELDS = [
  'firstName',
  'lastName',
  'email',
  'jobTitle',
  'createdAt',
  'updatedAt',
] as const;
export type PersonSortField = (typeof PERSON_SORT_FIELDS)[number];

/** API 输入 DTO：字段允许显式置 null（清空字段） */
type Nullable<T> = { [K in keyof T]?: T[K] | null };

export interface ListParams {
  search?: string;
  companyId?: string | null;
  sortBy?: PersonSortField;
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export async function listPeople(db: DbExecutor, workspaceId: string, params: ListParams) {
  const qb = repository(db, Person)
    .createQueryBuilder('person')
    .leftJoinAndSelect('person.company', 'company');

  qb.where('person.workspaceId = :workspaceId', { workspaceId });
  if (params.companyId) {
    qb.andWhere('person.companyId = :companyId', { companyId: params.companyId });
  }
  if (params.search) {
    qb.andWhere(
      "(person.firstName ILIKE :s OR person.lastName ILIKE :s OR CONCAT(person.lastName, person.firstName) ILIKE :s OR CONCAT_WS(' ', person.firstName, person.lastName) ILIKE :s OR person.email ILIKE :s OR company.name ILIKE :s)",
      { s: `%${params.search}%` },
    );
  }

  const sortBy = params.sortBy ?? 'createdAt';
  qb.orderBy(`person.${sortBy}`, params.order === 'asc' ? 'ASC' : 'DESC');

  const page = params.page ?? 1;
  const pageSize = Math.min(params.pageSize ?? 20, 100);
  qb.skip((page - 1) * pageSize).take(pageSize);

  const [items, total] = await qb.getManyAndCount();
  return { items, total, page, pageSize };
}

/** 按 id 取记录：跨租户返回 404。 */
export async function getPerson(db: DbExecutor, workspaceId: string, id: string): Promise<Person> {
  const person = await repository(db, Person).findOne({
    where: { id, workspaceId },
    relations: { company: true, opportunities: { stage: true } },
  });
  if (!person) throw AppError.notFound('联系人不存在');
  return person;
}

export async function createPerson(
  db: DbExecutor,
  workspaceId: string,
  dto: Nullable<Person> & { firstName: string },
  actorId: string,
): Promise<Person> {
  return withTransaction(db, async (em) => {
    if (dto.companyId != null) await requireTargetInWorkspace(em, workspaceId, 'company', dto.companyId);
    const repo = repository(em, Person);
    const person = await repo.save(repo.create({ ...(dto as Partial<Person>), workspaceId }));
    await logActivity(em, {
      workspaceId,
      targetType: 'person',
      targetId: person.id,
      type: 'created',
      title: `新建联系人「${personName(person)}」`.trimEnd(),
      actorId,
    });
    return person;
  });
}

export async function updatePerson(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  dto: Nullable<Person>,
  actorId: string,
): Promise<Person> {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Person);
    const person = await repo.findOneBy({ id, workspaceId });
    if (!person) throw AppError.notFound('联系人不存在');
    if (dto.companyId != null) await requireTargetInWorkspace(em, workspaceId, 'company', dto.companyId);

    const keys = Object.keys(dto).filter(
      (key) =>
        (person[key as keyof Person] ?? null) !== ((dto as Record<string, unknown>)[key] ?? null),
    );
    Object.assign(person, dto);
    const saved = await repo.save(person);

    if (keys.length > 0) {
      await logActivity(em, {
        workspaceId,
        targetType: 'person',
        targetId: saved.id,
        type: 'updated',
        title: `更新联系人「${personName(saved)}」`.trimEnd(),
        meta: { fields: keys },
        actorId,
      });
    }
    return saved;
  });
}

/**
 * 删除：主体 + 多态关联（notes/tasks/favorites/emails）同一事务清理 + deleted 审计。
 * 调用方负责角色闸门（owner|admin）。
 */
export async function deletePerson(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  actorId: string,
): Promise<void> {
  await withTransaction(db, async (em) => {
    const repo = repository(em, Person);
    const person = await repo.findOneBy({ id, workspaceId });
    if (!person) throw AppError.notFound('联系人不存在');

    // 事务内是同一个连接：级联 delete 顺序执行（pg 8.23 起同 client 并发 query 已弃用）
    const notes = await repository(em, Note).delete({ workspaceId, targetType: 'person', targetId: id });
    const tasks = await repository(em, Task).delete({ workspaceId, targetType: 'person', targetId: id });
    const favorites = await repository(em, Favorite).delete({ workspaceId, targetType: 'person', targetId: id });
    const emails = await repository(em, Email).delete({ workspaceId, targetType: 'person', targetId: id });
    await repo.remove(person);
    await logActivity(em, {
      workspaceId,
      targetType: 'person',
      targetId: id,
      type: 'deleted',
      title: `删除联系人「${personName(person)}」`.trimEnd(),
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
