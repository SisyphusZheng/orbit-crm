import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { favoriteCreateSchema, favoriteDeleteQuerySchema } from '../schemas';
import { validationHook } from '../validation';
import { addFavorite, listFavorites, removeFavorite } from '../../services/favorite.service';
import type { ApiEnv } from '../context';

export const favoritesRouter = new Hono<ApiEnv>()
  .get('/', async (c) => {
    const db = c.get('db');
    return c.json(await listFavorites(db, c.var.workspace.id, c.var.profile.id));
  })
  .post('/', zValidator('json', favoriteCreateSchema, validationHook), async (c) => {
    const db = c.get('db');
    const { targetType, targetId } = c.req.valid('json');
    return c.json(
      await addFavorite(db, c.var.workspace.id, c.var.profile.id, targetType, targetId),
      201,
    );
  })
  .delete('/', zValidator('query', favoriteDeleteQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    const { targetType, targetId } = c.req.valid('query');
    await removeFavorite(db, c.var.workspace.id, c.var.profile.id, targetType, targetId);
    return c.json({ ok: true });
  });
