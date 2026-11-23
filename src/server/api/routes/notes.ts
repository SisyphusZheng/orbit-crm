import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { AppError } from '../../errors';
import { isUuid, noteCreateSchema, noteListQuerySchema } from '../schemas';
import { validationHook } from '../validation';
import * as noteService from '../../services/note.service';
import type { ApiEnv } from '../context';

export const notesRouter = new Hono<ApiEnv>()
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('资源不存在');
    await next();
  })
  .get('/', zValidator('query', noteListQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    const { targetType, targetId } = c.req.valid('query');
    return c.json(await noteService.listNotes(db, c.var.workspace.id, targetType, targetId));
  })
  .post('/', zValidator('json', noteCreateSchema, validationHook), async (c) => {
    const db = c.get('db');
    const note = await noteService.createNote(
      db,
      c.var.workspace.id,
      c.req.valid('json'),
      c.var.profile.id,
    );
    return c.json(note, 201);
  })
  .delete('/:id', async (c) => {
    const db = c.get('db');
    await noteService.deleteNote(db, c.var.workspace.id, c.req.param('id'), c.var.profile.id);
    return c.json({ ok: true });
  });
