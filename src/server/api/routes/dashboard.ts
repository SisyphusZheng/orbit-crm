import { Hono } from 'hono';
import { getDashboardStats } from '../../services/dashboard.service';
import type { ApiEnv } from '../context';

export const dashboardRouter = new Hono<ApiEnv>().get('/', async (c) => {
  const db = c.get('db');
  return c.json(await getDashboardStats(db, c.var.workspace.id));
});
