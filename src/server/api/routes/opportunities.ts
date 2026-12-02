import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { isConstraintError } from '../../db/constraint-error';
import type { LostReason } from '../../domain/lost-reasons';
import { AppError } from '../../errors';
import { assertWorkspaceRole } from '../../middleware/workspace';
import {
  isUuid,
  opportunityCreateSchema,
  opportunityListQuerySchema,
  opportunityMoveSchema,
  opportunityUpdateSchema,
} from '../schemas';
import { validationHook } from '../validation';
import * as opportunityService from '../../services/opportunity.service';
import type { ApiEnv } from '../context';
import { aiSuggestionsRouter } from './ai-suggestions';
import { dealDiscoveryRouter } from './deal-discovery';

function contractLinkConflict(error: unknown): never {
  if (isConstraintError(error, '23503', 'FK_contracts_workspace_opportunity_company')) {
    throw new AppError(409, '该商机关联合同，不能更换公司或删除');
  }
  if (isConstraintError(error, '23503', 'FK_contract_sales_opportunity')) {
    throw new AppError(409, '该商机已关联合同续约或扩容，不能删除');
  }
  if (isConstraintError(error, '23503', 'FK_ai_suggestions_opportunity')) {
    throw new AppError(409, '该商机有已归档纪要，不能更换客户或删除');
  }
  if (isConstraintError(error, '23503', 'FK_leads_workspace_opportunity')) {
    throw new AppError(409, '该商机有来源线索，不能删除');
  }
  throw error;
}

export const opportunitiesRouter = new Hono<ApiEnv>()
  // 路径参数守卫：非 uuid 直接 404，避免打到数据库报 500。
  // `/:id/*` 覆盖 `PATCH /:id/move`（只挂 `/:id` 时 move 子路由不会经过守卫）。
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('资源不存在');
    await next();
  })
  .use('/:id/*', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('资源不存在');
    await next();
  })
  .route('/:id/discovery', dealDiscoveryRouter)
  .route('/:id/suggestions', aiSuggestionsRouter)
  .get('/', zValidator('query', opportunityListQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(
      await opportunityService.listOpportunities(db, c.var.workspace.id, c.req.valid('query')),
    );
  })
  .post('/', zValidator('json', opportunityCreateSchema, validationHook), async (c) => {
    const db = c.get('db');
    const opportunity = await opportunityService.createOpportunity(
      db,
      c.var.workspace.id,
      c.req.valid('json'),
      c.var.profile.id,
    );
    return c.json(opportunity, 201);
  })
  .get('/:id', async (c) => {
    const db = c.get('db');
    return c.json(
      await opportunityService.getOpportunity(db, c.var.workspace.id, c.req.param('id')),
    );
  })
  .patch('/:id', zValidator('json', opportunityUpdateSchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(
      await opportunityService.updateOpportunity(
        db,
        c.var.workspace.id,
        c.req.param('id'),
        c.req.valid('json'),
        c.var.profile.id,
      ).catch(contractLinkConflict),
    );
  })
  .patch('/:id/move', zValidator('json', opportunityMoveSchema, validationHook), async (c) => {
    const db = c.get('db');
    const { stageId, lostReason } = c.req.valid('json');
    return c.json(
      await opportunityService.moveOpportunity(
        db,
        c.var.workspace.id,
        c.req.param('id'),
        stageId,
        c.var.profile.id,
        lostReason as LostReason | undefined,
      ),
    );
  })
  .delete('/:id', async (c) => {
    // 最小角色闸门：删除商机仅 owner|admin
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    const db = c.get('db');
    await opportunityService.deleteOpportunity(
      db,
      c.var.workspace.id,
      c.req.param('id'),
      c.var.profile.id,
    ).catch(contractLinkConflict);
    return c.json({ ok: true });
  });
