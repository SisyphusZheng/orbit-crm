import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import { workspaceBusinessDate } from '../../domain/workspace-clock';
import { operationsActionSchema } from '../../domain/lifecycle-signals';
import { salesActionSchema } from '../../domain/lifecycle-sales';
import { deliveryActionSchema, lifecycleDate } from '../../domain/lifecycle';
import { AppError } from '../../errors';
import { applyDeliveryAction, getDelivery } from '../../services/delivery.service';
import { applyOperationsAction, getOperations } from '../../services/lifecycle-operations.service';
import { applySalesAction, getAccountCommercial, getContractCommercial } from '../../services/lifecycle-sales.service';
import type { ApiEnv } from '../context';
import { isUuid } from '../schemas';
import { validationHook } from '../validation';

function lifecycleContext(c: Context<ApiEnv>) {
  const contractId = c.req.param('id');
  if (!contractId || !isUuid(contractId)) throw AppError.notFound('合同不存在');
  return {
    contractId,
    workspaceId: c.var.workspace.id,
    timeZone: c.var.workspace.timeZone,
    actorId: c.var.profile.id,
    role: c.var.workspaceRole,
  };
}

const commercialQuery = z.object({ asOf: lifecycleDate.optional() });

export const accountCommercialRouter = new Hono<ApiEnv>()
  .get('/:companyId/commercial', zValidator('query', commercialQuery, validationHook), async (c) => {
    const { companyId } = c.req.param();
    if (!isUuid(companyId)) throw AppError.notFound('客户公司不存在');
    return c.json(await getAccountCommercial(c.var.db, c.var.workspace.id, companyId, c.req.valid('query').asOf ?? workspaceBusinessDate(c.var.workspace.timeZone)));
  });

export const contractLifecycleRouter = new Hono<ApiEnv>()
  .get('/', async (c) => c.json(await getDelivery(c.var.db, lifecycleContext(c))))
  .get('/sales', zValidator('query', commercialQuery, validationHook), async (c) =>
    c.json(await getContractCommercial(c.var.db, lifecycleContext(c), c.req.valid('query').asOf ?? workspaceBusinessDate(c.var.workspace.timeZone))),
  )
  .post('/sales', zValidator('json', salesActionSchema, validationHook), async (c) =>
    c.json(await applySalesAction(c.var.db, lifecycleContext(c), c.req.valid('json'))),
  )
  .get('/operations', async (c) => c.json(await getOperations(c.var.db, lifecycleContext(c))))
  .post('/operations', zValidator('json', operationsActionSchema, validationHook), async (c) =>
    c.json(await applyOperationsAction(c.var.db, lifecycleContext(c), c.req.valid('json'))),
  )
  .post('/', zValidator('json', deliveryActionSchema, validationHook), async (c) =>
    c.json(await applyDeliveryAction(c.var.db, lifecycleContext(c), c.req.valid('json'))),
  );
