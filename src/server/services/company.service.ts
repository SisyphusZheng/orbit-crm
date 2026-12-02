import { Company } from '../entities/company';
import { Email } from '../entities/email';
import { Favorite } from '../entities/favorite';
import { Note } from '../entities/note';
import { Task } from '../entities/task';
import { AppError } from '../errors';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import { logActivity } from './activity.service';

export const COMPANY_SORT_FIELDS = [
  'name',
  'domain',
  'industry',
  'employees',
  'createdAt',
  'updatedAt',
] as const;
export type CompanySortField = (typeof COMPANY_SORT_FIELDS)[number];

/** API 输入 DTO：字段允许显式置 null（清空字段） */
type Nullable<T> = { [K in keyof T]?: T[K] | null };

export interface ListParams {
  search?: string;
  sortBy?: CompanySortField;
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

/** 白名单 + 参数化查询：排序字段与搜索词都不直接拼接 SQL；查询强制限定工作区。 */
export async function listCompanies(db: DbExecutor, workspaceId: string, params: ListParams) {
  const qb = repository(db, Company).createQueryBuilder('company');

  qb.where('company.workspaceId = :workspaceId', { workspaceId });
  if (params.search) {
    qb.andWhere('(company.name ILIKE :s OR company.domain ILIKE :s OR company.industry ILIKE :s)', {
      s: `%${params.search}%`,
    });
  }

  const sortBy = params.sortBy ?? 'createdAt';
  const order = params.order === 'asc' ? 'ASC' : 'DESC';
  qb.orderBy(`company.${sortBy}`, order).addOrderBy('company.id', order);

  const page = params.page ?? 1;
  const pageSize = Math.min(params.pageSize ?? 20, 100);
  qb.skip((page - 1) * pageSize).take(pageSize);

  const [items, total] = await qb.getManyAndCount();
  return { items, total, page, pageSize };
}

/** 按 id 取记录：跨租户返回 404（不区分不存在/无权限）。 */
export async function getCompany(
  db: DbExecutor,
  workspaceId: string,
  id: string,
): Promise<Company> {
  const company = await repository(db, Company).findOne({
    where: { id, workspaceId },
    relations: { people: true, opportunities: { stage: true } },
  });
  if (!company) throw AppError.notFound('公司不存在');
  return company;
}

export async function createCompany(
  db: DbExecutor,
  workspaceId: string,
  dto: Nullable<Company> & { name: string },
  actorId: string,
): Promise<Company> {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Company);
    const company = await repo.save(repo.create({ ...(dto as Partial<Company>), workspaceId }));
    await logActivity(em, {
      workspaceId,
      targetType: 'company',
      targetId: company.id,
      type: 'created',
      title: `创建公司「${company.name}」`,
      actorId,
    });
    return company;
  });
}

/** 变更审计：记录被修改的字段名列表，供时间线展示 */
function changedKeys(entity: Record<string, unknown>, dto: Record<string, unknown>): string[] {
  return Object.keys(dto).filter((key) => {
    const before = entity[key];
    const after = dto[key];
    return (before ?? null) !== (after ?? null);
  });
}

export async function updateCompany(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  dto: Nullable<Company>,
  actorId: string,
): Promise<Company> {
  return withTransaction(db, async (em) => {
    const repo = repository(em, Company);
    const company = await repo.findOneBy({ id, workspaceId });
    if (!company) throw AppError.notFound('公司不存在');

    const keys = changedKeys(
      company as unknown as Record<string, unknown>,
      dto as Record<string, unknown>,
    );
    Object.assign(company, dto);
    const saved = await repo.save(company);

    if (keys.length > 0) {
      await logActivity(em, {
        workspaceId,
        targetType: 'company',
        targetId: saved.id,
        type: 'updated',
        title: `更新公司「${saved.name}」`,
        meta: { fields: keys },
        actorId,
      });
    }
    return saved;
  });
}

/**
 * 删除：主体 + 多态关联（notes/tasks/favorites/emails）在同一事务内清理，并写 deleted 审计。
 * 调用方负责角色闸门（owner|admin）。activities 保留作为历史痕迹。
 */
export async function deleteCompany(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  actorId: string,
): Promise<void> {
  await withTransaction(db, async (em) => {
    const repo = repository(em, Company);
    const company = await repo.findOneBy({ id, workspaceId });
    if (!company) throw AppError.notFound('公司不存在');

    // 事务内是同一个连接：级联 delete 顺序执行（pg 8.23 起同 client 并发 query 已弃用）
    const notes = await repository(em, Note).delete({ workspaceId, targetType: 'company', targetId: id });
    const tasks = await repository(em, Task).delete({ workspaceId, targetType: 'company', targetId: id });
    const favorites = await repository(em, Favorite).delete({ workspaceId, targetType: 'company', targetId: id });
    const emails = await repository(em, Email).delete({ workspaceId, targetType: 'company', targetId: id });
    await repo.remove(company);
    await logActivity(em, {
      workspaceId,
      targetType: 'company',
      targetId: id,
      type: 'deleted',
      title: `删除公司「${company.name}」`,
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
