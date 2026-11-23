import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { validationHook } from '../validation';
import { activityListQuerySchema } from '../schemas';
import { listActivities } from '../../services/activity.service';
import type { ApiEnv } from '../context';

export const activitiesRouter = new Hono<ApiEnv>().get(
  '/',
  zValidator('query', activityListQuerySchema, validationHook),
  async (c) => {
    const db = c.get('db');
    const { targetType, targetId } = c.req.valid('query');
    return c.json(await listActivities(db, c.var.workspace.id, targetType, targetId));
  },
);
