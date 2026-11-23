import { Note, type TargetType } from '../entities/note';
import { AppError } from '../errors';
import { repository, withTransaction, type DbExecutor } from '../db/executor';
import { logActivity } from './activity.service';
import { requireTargetInWorkspace } from './tenant';

/** 列表：工作区 + 多态目标过滤（跨租户目标返回空列表，不泄漏目标是否存在）。 */
export async function listNotes(
  db: DbExecutor,
  workspaceId: string,
  targetType: TargetType,
  targetId: string,
) {
  return repository(db, Note).find({
    where: { workspaceId, targetType, targetId },
    order: { createdAt: 'DESC' },
  });
}

export async function createNote(
  db: DbExecutor,
  workspaceId: string,
  input: { targetType: TargetType; targetId: string; body: string },
  actorId: string,
): Promise<Note> {
  return withTransaction(db, async (em) => {
    await requireTargetInWorkspace(em, workspaceId, input.targetType, input.targetId);
    const repo = repository(em, Note);
    const note = await repo.save(repo.create({ ...input, workspaceId, authorId: actorId }));
    await logActivity(em, {
      workspaceId,
      targetType: input.targetType,
      targetId: input.targetId,
      type: 'note_added',
      title: `添加备注「${input.body.slice(0, 40)}${input.body.length > 40 ? '…' : ''}」`,
      meta: { noteId: note.id },
      actorId,
    });
    return note;
  });
}

/** 删除备注：租户内按 id 查找（跨租户 404），与 deleted 审计同事务。 */
export async function deleteNote(
  db: DbExecutor,
  workspaceId: string,
  id: string,
  actorId: string,
): Promise<void> {
  await withTransaction(db, async (em) => {
    const repo = repository(em, Note);
    const note = await repo.findOneBy({ id, workspaceId });
    if (!note) throw AppError.notFound('备注不存在');
    await repo.remove(note);
    await logActivity(em, {
      workspaceId,
      targetType: note.targetType,
      targetId: note.targetId,
      type: 'deleted',
      title: `删除备注「${note.body.slice(0, 40)}${note.body.length > 40 ? '…' : ''}」`,
      meta: { noteId: note.id },
      actorId,
    });
  });
}
