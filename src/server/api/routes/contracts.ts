import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  CONTRACT_SIGN_ROLES,
  contractDraftSchema,
  contractSignSchema,
  contractUpdateSchema,
} from '../../domain/contract';
import { AppError } from '../../errors';
import { assertWorkspaceRole } from '../../middleware/workspace';
import * as contracts from '../../services/contract.service';
import type { ApiEnv } from '../context';
import { contractListQuerySchema, isUuid } from '../schemas';
import { validationHook } from '../validation';

export const contractsRouter = new Hono<ApiEnv>()
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('合同不存在');
    await next();
  })
  .use('/:id/sign', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('合同不存在');
    assertWorkspaceRole(c.var.workspaceRole, CONTRACT_SIGN_ROLES);
    await next();
  })
  .get('/', zValidator('query', contractListQuerySchema, validationHook), async (c) =>
    c.json(await contracts.listContracts(c.var.db, c.var.workspace.id, c.req.valid('query'))),
  )
  .post('/', zValidator('json', contractDraftSchema, validationHook), async (c) =>
    c.json(await contracts.createContract(c.var.db, c.var.workspace.id, c.req.valid('json')), 201),
  )
  .get('/:id', async (c) => {
    const detail = await contracts.getContract(c.var.db, c.var.workspace.id, c.req.param('id'));
    const canSign = detail.status === 'draft' && CONTRACT_SIGN_ROLES.some((role) => role === c.var.workspaceRole);
    return c.json({ ...detail, canSign });
  })
  .patch('/:id', zValidator('json', contractUpdateSchema, validationHook), async (c) =>
    c.json(await contracts.updateContract(c.var.db, c.var.workspace.id, c.req.param('id'), c.req.valid('json'))),
  )
  .post('/:id/sign', zValidator('json', contractSignSchema, validationHook), async (c) =>
    c.json(await contracts.signContract(
      c.var.db, c.var.workspace.id, c.req.param('id'), c.req.valid('json'), c.var.profile.id,
    )),
  );
