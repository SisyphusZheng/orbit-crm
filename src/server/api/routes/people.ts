import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { AppError } from '../../errors';
import { assertWorkspaceRole } from '../../middleware/workspace';
import {
  isUuid,
  personCreateSchema,
  personListQuerySchema,
  personUpdateSchema,
} from '../schemas';
import { validationHook } from '../validation';
import * as personService from '../../services/person.service';
import type { ApiEnv } from '../context';

export const peopleRouter = new Hono<ApiEnv>()
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('资源不存在');
    await next();
  })
  .get('/', zValidator('query', personListQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(await personService.listPeople(db, c.var.workspace.id, c.req.valid('query')));
  })
  .post('/', zValidator('json', personCreateSchema, validationHook), async (c) => {
    const db = c.get('db');
    const person = await personService.createPerson(
      db,
      c.var.workspace.id,
      c.req.valid('json'),
      c.var.profile.id,
    );
    return c.json(person, 201);
  })
  .get('/:id', async (c) => {
    const db = c.get('db');
    return c.json(await personService.getPerson(db, c.var.workspace.id, c.req.param('id')));
  })
  .patch('/:id', zValidator('json', personUpdateSchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(
      await personService.updatePerson(
        db,
        c.var.workspace.id,
        c.req.param('id'),
        c.req.valid('json'),
        c.var.profile.id,
      ),
    );
  })
  .delete('/:id', async (c) => {
    // 最小角色闸门：删除联系人仅 owner|admin
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    const db = c.get('db');
    await personService.deletePerson(db, c.var.workspace.id, c.req.param('id'), c.var.profile.id);
    return c.json({ ok: true });
  });
