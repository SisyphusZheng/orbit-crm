import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { searchQuerySchema } from '../schemas';
import { validationHook } from '../validation';
import { globalSearch } from '../../services/search.service';
import type { ApiEnv } from '../context';

export const searchRouter = new Hono<ApiEnv>().get(
  '/',
  zValidator('query', searchQuerySchema, validationHook),
  async (c) => {
    const db = c.get('db');
    return c.json(await globalSearch(db, c.var.workspace.id, c.req.valid('query').q));
  },
);
