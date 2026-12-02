import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { rawQuery, repository, withTransaction, type DbExecutor } from '../db/executor';
import { Membership } from '../entities/membership';
import type { Profile } from '../entities/profile';
import { AppError } from '../errors';

type InviteRecord = {
  id: string;
  workspaceId: string;
  email: string;
  acceptedById: string | null;
  createdAt: Date;
  expired: boolean;
};

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createInvitation(db: DbExecutor, workspaceId: string, actorId: string, email: string) {
  const token = randomBytes(32).toString('base64url');
  const [result] = await rawQuery<{ expiresAt: Date }[]>(db, `
    INSERT INTO workspace_invitations ("workspaceId", email, "tokenHash", "invitedById", "expiresAt")
    VALUES ($1, $2, $3, $4, now() + interval '7 days')
    RETURNING "expiresAt"
  `, [workspaceId, email, tokenHash(token), actorId]);
  return { token, expiresAt: result.expiresAt };
}

export function acceptInvitation(db: DbExecutor, profile: Pick<Profile, 'id' | 'email'>, token: string) {
  return withTransaction(db, async (em) => {
    const [invite] = await rawQuery<InviteRecord[]>(em, `
      SELECT id, "workspaceId", email, "acceptedById", "createdAt", ("expiresAt" <= now()) AS expired
      FROM workspace_invitations WHERE "tokenHash" = $1 FOR UPDATE
    `, [tokenHash(token)]);
    if (!invite) throw AppError.notFound('邀请无效或已撤回');
    if (profile.email.trim().toLowerCase() !== invite.email) {
      throw AppError.forbidden('请使用收到邀请的邮箱登录');
    }

    const members = repository(em, Membership);
    const key = { workspaceId: invite.workspaceId, userId: profile.id };
    const previous = await members.findOne({ where: key, lock: { mode: 'for_no_key_update' } });
    if (invite.acceptedById) {
      if (invite.acceptedById !== profile.id || !previous || previous.disabledAt) {
        throw new AppError(410, '邀请已经使用，请联系管理员重新邀请');
      }
      return { workspaceId: invite.workspaceId, profileId: profile.id };
    }
    if (invite.expired) throw new AppError(410, '邀请已过期，请联系管理员重新邀请');

    if (previous?.disabledAt) {
      if (invite.createdAt <= previous.disabledAt) throw new AppError(410, '邀请在成员停用前发出，请重新邀请');
      await members.update({ id: previous.id }, { disabledAt: null });
    } else if (!previous) {
      await members.createQueryBuilder().insert().values({ ...key, id: randomUUID(), role: 'member' })
        .orIgnore().execute();
    }
    await rawQuery(em, `
      UPDATE workspace_invitations SET "acceptedById" = $2, "acceptedAt" = now() WHERE id = $1
    `, [invite.id, profile.id]);
    return { workspaceId: invite.workspaceId, profileId: profile.id };
  });
}
