import { randomUUID } from 'node:crypto';
import { In, IsNull } from 'typeorm';
import type { DbExecutor } from '../db/executor';
import { rawQuery, repository, withTransaction } from '../db/executor';
import { seedDefaultStages } from '../db/seed';
import {
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  DEFAULT_WORKSPACE_SLUG,
  type WorkspaceRole,
} from '../domain/workspace-constants';
import { Membership } from '../entities/membership';
import { Profile } from '../entities/profile';
import { Workspace } from '../entities/workspace';
import { AppError } from '../errors';
import { DEFAULT_WORKSPACE_TIME_ZONE } from '../domain/workspace-clock';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  timeZone: string;
}

export async function updateWorkspaceTimeZone(db: DbExecutor, id: string, timeZone: string) {
  const [settings] = await rawQuery<{ name: string }[]>(db, 'SELECT name FROM pg_timezone_names WHERE lower(name) = lower($1) LIMIT 1', [timeZone]);
  if (!settings) throw AppError.badRequest('当前数据库不支持此时区');
  await repository(db, Workspace).update({ id }, { timeZone: settings.name });
  return { timeZone: settings.name };
}

export function listWorkspaceMembers(db: DbExecutor, workspaceId: string) {
  return repository(db, Membership).createQueryBuilder('membership')
    .innerJoin(Profile, 'profile', 'profile.id = membership.userId')
    .select('profile.id', 'id')
    .addSelect('COALESCE(profile.name, profile.email)', 'name')
    .addSelect('membership.role', 'role')
    .where({ workspaceId, disabledAt: IsNull() })
    .orderBy('name', 'ASC')
    .addOrderBy('profile.id', 'ASC')
    .getRawMany<{ id: string; name: string; role: WorkspaceRole }>();
}

/** 当前用户可见的工作区列表（带本人角色），按加入时间升序（第一个 = 默认工作区）。 */
export async function listWorkspacesForUser(
  db: DbExecutor,
  userId: string,
  workspaceScope?: string | null,
): Promise<WorkspaceSummary[]> {
  const memberships = await repository(db, Membership).find({
    where: { userId, disabledAt: IsNull(), ...(workspaceScope ? { workspaceId: workspaceScope } : {}) },
    order: { createdAt: 'ASC' },
  });
  if (memberships.length === 0) return [];

  const workspaces = await repository(db, Workspace).find({
    where: { id: In(memberships.map((membership) => membership.workspaceId)) },
  });
  const byId = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  return memberships.flatMap((membership) => {
    const workspace = byId.get(membership.workspaceId);
    if (!workspace) return [];
    return [
      {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        role: membership.role,
        timeZone: workspace.timeZone,
      },
    ];
  });
}

/** 取默认工作区；不存在时按约定 id/slug 幂等创建（本地开发/调试用）。 */
export async function ensureDefaultWorkspace(db: DbExecutor): Promise<Workspace> {
  const repo = repository(db, Workspace);
  const existing = await repo.findOneBy({ slug: DEFAULT_WORKSPACE_SLUG });
  if (existing) return existing;
  await repo
    .createQueryBuilder()
    .insert()
    .values({
      id: DEFAULT_WORKSPACE_ID,
      name: DEFAULT_WORKSPACE_NAME,
      slug: DEFAULT_WORKSPACE_SLUG,
    })
    .orIgnore()
    .execute();
  const created = await repo.findOneBy({ slug: DEFAULT_WORKSPACE_SLUG });
  if (!created) throw new AppError(500, '默认工作区初始化失败');
  return created;
}

/**
 * 调试用（仅 APP_ENV=development）：给没有 membership 的调试 profile 在默认工作区补一条成员关系，
 * 角色由 X-Debug-Role 指定；已存在则不修改（角色覆盖只作用在单请求上下文，不落库）。
 */
export async function ensureDebugMembership(
  db: DbExecutor,
  profileId: string,
  role: WorkspaceRole,
): Promise<Membership> {
  const workspace = await ensureDefaultWorkspace(db);
  const repo = repository(db, Membership);
  const existing = await repo.findOneBy({ userId: profileId, workspaceId: workspace.id });
  if (existing?.disabledAt) throw AppError.forbidden('当前账号无权访问该工作区');
  if (existing) return existing;
  await repo
    .createQueryBuilder()
    .insert()
    .values({ id: randomUUID(), workspaceId: workspace.id, userId: profileId, role })
    .orIgnore()
    .execute();
  const created = await repo.findOneBy({ userId: profileId, workspaceId: workspace.id });
  if (!created) throw new AppError(500, '调试成员初始化失败');
  if (created.disabledAt) throw AppError.forbidden('当前账号无权访问该工作区');
  return created;
}

/** slug 化：ASCII 字母数字转小写连字符；中文名等无法生成时回退随机 slug。 */
function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'workspace';
}

async function uniqueSlug(db: DbExecutor, name: string): Promise<string> {
  const repo = repository(db, Workspace);
  const base = slugify(name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${randomUUID().slice(0, 6)}`;
    if (!(await repo.findOneBy({ slug: candidate }))) return candidate;
  }
  return `workspace-${randomUUID().slice(0, 8)}`;
}

/**
 * 创建租户：workspace + 7 个默认阶段 + 当前用户 owner membership，同一事务内完成。
 * 调用方负责角色闸门（owner|admin）。
 */
export async function createWorkspace(
  db: DbExecutor,
  actorId: string,
  name: string,
): Promise<WorkspaceSummary> {
  return withTransaction(db, async (em) => {
    const workspaceRepo = repository(em, Workspace);
    const slug = await uniqueSlug(em, name);
    const workspace = await workspaceRepo.save(
      workspaceRepo.create({ id: randomUUID(), name, slug }),
    );
    await seedDefaultStages(em, workspace.id);
    const membershipRepo = repository(em, Membership);
    await membershipRepo.save(
      membershipRepo.create({
        id: randomUUID(),
        workspaceId: workspace.id,
        userId: actorId,
        role: 'owner',
      }),
    );
    return { id: workspace.id, name: workspace.name, slug: workspace.slug, role: 'owner',
      timeZone: workspace.timeZone ?? DEFAULT_WORKSPACE_TIME_ZONE };
  });
}
