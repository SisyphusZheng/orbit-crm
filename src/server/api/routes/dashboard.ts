import { Hono } from 'hono';
import { workspaceClock } from '../../domain/workspace-clock';
import { getDashboardStats } from '../../services/dashboard.service';
import type { ApiEnv } from '../context';

export const dashboardRouter = new Hono<ApiEnv>().get('/', async (c) => {
  const db = c.get('db');
  const { id, timeZone } = c.var.workspace;
  return c.json(await getDashboardStats(db, id, workspaceClock(timeZone)));
});
