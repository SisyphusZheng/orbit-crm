import { zValidator } from '@hono/zod-validator';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { leadBatchSchema, leadConvertSchema, leadCreateSchema, leadDispositionSchema, leadTransferSchema } from '../../domain/lead';
import { AppError } from '../../errors';
import * as leads from '../../services/lead.service';
import type { ApiEnv } from '../context';
import { isUuid, leadListQuerySchema } from '../schemas';
import { validationHook } from '../validation';

function context(c: Context<ApiEnv>) {
  return { workspaceId: c.var.workspace.id, actor: { id: c.var.profile.id, role: c.var.workspaceRole } };
}

export const leadsRouter = new Hono<ApiEnv>()
  .post('/import', zValidator('json', leadBatchSchema, validationHook), async (c) =>
    c.json(await leads.importLeads(c.var.db, context(c), c.req.valid('json').text)),
  )
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('线索不存在');
    await next();
  })
  .use('/:id/*', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('线索不存在');
    await next();
  })
  .get('/', zValidator('query', leadListQuerySchema, validationHook), async (c) =>
    c.json(await leads.listLeads(c.var.db, c.var.workspace.id, c.req.valid('query'))),
  )
  .post('/', zValidator('json', leadCreateSchema, validationHook), async (c) => {
    const result = await leads.createLead(c.var.db, context(c), c.req.valid('json'));
    return c.json(result, result.created ? 201 : 200);
  })
  .get('/:id', async (c) =>
    c.json(await leads.getLead(c.var.db, context(c), c.req.param('id'))),
  )
  .post('/:id/claim', async (c) =>
    c.json(await leads.claimLead(c.var.db, context(c), c.req.param('id'))),
  )
  .patch('/:id/disposition', zValidator('json', leadDispositionSchema, validationHook), async (c) =>
    c.json(await leads.changeLeadDisposition(c.var.db, context(c), c.req.param('id'), c.req.valid('json'))),
  )
  .post('/:id/transfer', zValidator('json', leadTransferSchema, validationHook), async (c) =>
    c.json(await leads.transferLead(c.var.db, context(c), c.req.param('id'), c.req.valid('json').ownerId)),
  )
  .post('/:id/convert', zValidator('json', leadConvertSchema, validationHook), async (c) => {
    const result = await leads.convertLead(c.var.db, context(c), c.req.param('id'), c.req.valid('json'));
    return c.json(result, result.created ? 201 : 200);
  });
