import { Hono } from 'hono';
import type { ApiEnv } from '../context';

/** 当前登录用户（authMiddleware 注入） */
export const meRouter = new Hono<ApiEnv>().get('/', async (c) => {
  return c.json(c.var.profile);
});
