import type { EntityManager } from 'typeorm';
import { rawQuery } from '../db/executor';
import type { LifecycleActor } from '../domain/lifecycle';
import { AppError } from '../errors';

export async function lockLifecycleActors(em: EntityManager, workspaceId: string, ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  const actors = await rawQuery<LifecycleActor[]>(em, `
    SELECT p.id, COALESCE(p.name, p.email) AS name
    FROM public.memberships m JOIN public.profiles p ON p.id = m."userId"
    WHERE m."workspaceId" = $1 AND m."userId" = ANY($2::uuid[]) AND m."disabledAt" IS NULL
    ORDER BY m."userId" FOR SHARE OF m
  `, [workspaceId, uniqueIds]);
  if (actors.length !== uniqueIds.length) throw AppError.forbidden('该成员不是当前工作区在职成员');
  return actors;
}

export async function requireLifecycleActor(em: EntityManager, workspaceId: string, id: string) {
  const [actor] = await lockLifecycleActors(em, workspaceId, [id]);
  return actor;
}
