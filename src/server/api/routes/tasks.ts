import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { workspaceClock } from '../../domain/workspace-clock';
import { AppError } from '../../errors';
import { isUuid, taskCreateSchema, taskListQuerySchema, taskUpdateSchema } from '../schemas';
import { validationHook } from '../validation';
import * as taskService from '../../services/task.service';
import type { ApiEnv } from '../context';

export const tasksRouter = new Hono<ApiEnv>()
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('资源不存在');
    await next();
  })
  .get('/', zValidator('query', taskListQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    const { id, timeZone } = c.var.workspace;
    return c.json(await taskService.listTasks(db, id, c.req.valid('query'), workspaceClock(timeZone)));
  })
  .post('/', zValidator('json', taskCreateSchema, validationHook), async (c) => {
    const db = c.get('db');
    const task = await taskService.createTask(
      db,
      c.var.workspace.id,
      c.req.valid('json'),
      c.var.profile.id,
    );
    return c.json(task, 201);
  })
  .patch('/:id', zValidator('json', taskUpdateSchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(
      await taskService.updateTask(
        db,
        c.var.workspace.id,
        c.req.param('id'),
        c.req.valid('json'),
        c.var.profile.id,
      ),
    );
  })
  .delete('/:id', async (c) => {
    const db = c.get('db');
    await taskService.deleteTask(db, c.var.workspace.id, c.req.param('id'), c.var.profile.id);
    return c.json({ ok: true });
  });
