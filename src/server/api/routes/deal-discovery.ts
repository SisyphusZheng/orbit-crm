import { zValidator } from '@hono/zod-validator';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { discoverySchema, procurementRoleSchema } from '../../domain/deal-discovery';
import * as discovery from '../../services/deal-discovery.service';
import type { ApiEnv } from '../context';
import { validationHook } from '../validation';

function scope({ var: context }: Context<ApiEnv>) {
  return { workspaceId: context.workspace.id, actorId: context.profile.id, role: context.workspaceRole };
}

export const dealDiscoveryRouter = new Hono<ApiEnv>()
  .get('/', async (c) => c.json(await discovery.getDiscovery(c.var.db, scope(c), c.req.param('id') ?? '')))
  .patch('/', zValidator('json', discoverySchema, validationHook), async (c) =>
    c.json(await discovery.saveDiscovery(c.var.db, scope(c), c.req.param('id') ?? '', c.req.valid('json'))),
  )
  .post('/roles', zValidator('json', procurementRoleSchema, validationHook), async (c) =>
    c.json(await discovery.changeProcurementRole(c.var.db, scope(c), c.req.param('id') ?? '', c.req.valid('json'), false)),
  )
  .delete('/roles', zValidator('query', procurementRoleSchema, validationHook), async (c) =>
    c.json(await discovery.changeProcurementRole(c.var.db, scope(c), c.req.param('id') ?? '', c.req.valid('query'), true)),
  );
