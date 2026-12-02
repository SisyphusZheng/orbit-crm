import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { validationHook } from '../validation';
import { Hono } from 'hono';
import { getDashboardStats } from '../../services/dashboard.service';
import type { ApiEnv } from '../context';

export const dashboardRouter = new Hono<ApiEnv>().get('/', zValidator('query', z.object({ dayStart: z.iso.datetime({ offset: true }).optional() }), validationHook), async (c) => {
  const db = c.get('db');
  return c.json(await getDashboardStats(db, c.var.workspace.id, c.req.valid('query').dayStart));
});
