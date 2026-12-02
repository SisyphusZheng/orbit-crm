import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  CONTRACT_SIGN_ROLES,
  contractApprovalSchema,
  contractDraftSchema,
  contractSignSchema,
  contractUpdateSchema,
} from '../../domain/contract';
import { workspaceBusinessDate } from '../../domain/workspace-clock';
import { AppError } from '../../errors';
import { assertWorkspaceRole } from '../../middleware/workspace';
import { approveContractTerms } from '../../services/contract-approval.service';
import * as contracts from '../../services/contract.service';
import { backfillRenewals } from '../../services/lifecycle-sales.service';
import type { ApiEnv } from '../context';
import { contractListQuerySchema, isUuid } from '../schemas';
import { validationHook } from '../validation';
import { accountCommercialRouter, contractLifecycleRouter } from './contract-lifecycle';

export const contractsRouter = new Hono<ApiEnv>()
  .route('/:id/lifecycle', contractLifecycleRouter)
  .route('/company', accountCommercialRouter)
  .post('/renewal-due/run', zValidator('json', contractListQuerySchema.pick({ companyId: true, search: true }), validationHook), async (c) => {
    assertWorkspaceRole(c.var.workspaceRole, CONTRACT_SIGN_ROLES);
    return c.json(await backfillRenewals(c.var.db, {
      workspaceId: c.var.workspace.id, timeZone: c.var.workspace.timeZone, actorId: c.var.profile.id, role: c.var.workspaceRole,
    }, c.req.valid('json')));
  })
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('合同不存在');
    await next();
  })
  .use('/:id/sign', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('合同不存在');
    assertWorkspaceRole(c.var.workspaceRole, CONTRACT_SIGN_ROLES);
    await next();
  })
  .use('/:id/approve-terms', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('合同不存在');
    assertWorkspaceRole(c.var.workspaceRole, CONTRACT_SIGN_ROLES);
    await next();
  })
  .get('/', zValidator('query', contractListQuerySchema, validationHook), async (c) => {
    const result = await contracts.listContracts(c.var.db, c.var.workspace.id, c.req.valid('query'), workspaceBusinessDate(c.var.workspace.timeZone));
    return c.json({
      ...result,
      canBackfill: CONTRACT_SIGN_ROLES.some((role) => role === c.var.workspaceRole),
    });
  })
  .post('/', zValidator('json', contractDraftSchema, validationHook), async (c) =>
    c.json(await contracts.createContract(c.var.db, c.var.workspace.id, c.req.valid('json')), 201),
  )
  .get('/:id', async (c) => {
    const detail = await contracts.getContract(c.var.db, c.var.workspace.id, c.req.param('id'), workspaceBusinessDate(c.var.workspace.timeZone));
    const isApprover = CONTRACT_SIGN_ROLES.some((role) => role === c.var.workspaceRole);
    const canApproveTerms = detail.status === 'draft' && !detail.saleDeclined && isApprover;
    const canSign = canApproveTerms && (!detail.approval.required || Boolean(detail.approval.current));
    return c.json({ ...detail, canSign, canApproveTerms });
  })
  .patch('/:id', zValidator('json', contractUpdateSchema, validationHook), async (c) =>
    c.json(await contracts.updateContract(c.var.db, c.var.workspace.id, c.req.param('id'), c.req.valid('json'))),
  )
  .post('/:id/approve-terms', zValidator('json', contractApprovalSchema, validationHook), async (c) =>
    c.json(await approveContractTerms(
      c.var.db, c.var.workspace.id, c.req.param('id'), c.req.valid('json'), c.var.profile.id, workspaceBusinessDate(c.var.workspace.timeZone),
    )),
  )
  .post('/:id/sign', zValidator('json', contractSignSchema, validationHook), async (c) =>
    c.json(await contracts.signContract(
      c.var.db, c.var.workspace.id, c.req.param('id'), c.req.valid('json'), c.var.profile.id, workspaceBusinessDate(c.var.workspace.timeZone),
    )),
  );
