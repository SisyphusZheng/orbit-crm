import { In } from 'typeorm';
import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import type { MemberOffboardInput } from '../domain/workspace-offboarding';
import { Activity } from '../entities/activity';
import { Membership } from '../entities/membership';
import { AppError } from '../errors';

export function offboardMember(db: DbExecutor, workspaceId: string, actorId: string, input: MemberOffboardInput) {
  const { departingId, replacementId } = input;
  return withTransaction(db, async (em) => {
    const members = repository(em, Membership);
    // 先锁有效成员，再移交线索和商机。认领、移交和邀请接受沿用相同的成员锁顺序。
    const locked = await members.createQueryBuilder('member')
      .where({ workspaceId, userId: In([departingId, replacementId]) })
      .orderBy('member.userId', 'ASC')
      .setLock('for_no_key_update').getMany();
    const departing = locked.find((member) => member.userId === departingId);
    const replacement = locked.find((member) => member.userId === replacementId);
    if (!departing || departing.disabledAt) throw AppError.notFound('离开的成员已停用或不在当前工作区');
    if (!replacement || replacement.disabledAt) throw AppError.notFound('接手人不是当前工作区的有效成员');
    if (departing.role !== 'member' || departingId === actorId) {
      throw AppError.forbidden('仅可停用其他普通成员');
    }

    const args = [workspaceId, departingId, replacementId, actorId];
    const [{ records: leads }] = await rawQuery<{ records: { id: string }[] }[]>(em,
      `WITH changed AS (
         UPDATE leads AS lead SET "ownerId" = $3, "assignedById" = $4,
           "assignedAt" = now(), "updatedAt" = now()
         WHERE lead."workspaceId" = $1 AND lead."ownerId" = $2
           AND lead."discardReason" IS NULL
           AND (lead."opportunityId" IS NULL OR EXISTS (
             SELECT 1 FROM opportunities AS deal JOIN pipeline_stages AS stage
               ON stage."workspaceId" = deal."workspaceId" AND stage.id = deal."stageId"
             WHERE deal."workspaceId" = lead."workspaceId" AND deal.id = lead."opportunityId"
               AND NOT stage."isWon" AND NOT stage."isLost"
           ))
         RETURNING id
       ) SELECT COALESCE(json_agg(changed), '[]') AS records FROM changed`,
      args,
    );
    const [{ records: opportunities }] = await rawQuery<{ records: { id: string }[] }[]>(em, `
      WITH changed AS (
        UPDATE opportunities AS deal SET "ownerId" = $3, "updatedAt" = now()
        FROM pipeline_stages AS stage
        WHERE deal."workspaceId" = $1 AND deal."ownerId" = $2
          AND stage."workspaceId" = deal."workspaceId" AND stage.id = deal."stageId"
          AND NOT stage."isWon" AND NOT stage."isLost"
        RETURNING deal.id
      ) SELECT COALESCE(json_agg(changed), '[]') AS records FROM changed
    `, args.slice(0, 3));
    if (opportunities.length) {
      await repository(em, Activity).insert(opportunities.map(({ id }) => ({
        workspaceId, actorId, targetType: 'opportunity', targetId: id,
        type: 'updated', title: '成员离开，移交商机负责人', meta: { departingId, replacementId },
      })));
    }

    await members.update({ id: departing.id }, { disabledAt: () => 'now()' });
    return { movedLeads: leads.length, movedOpportunities: opportunities.length };
  });
}
