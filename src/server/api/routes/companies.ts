import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { isConstraintError } from '../../db/constraint-error';
import { AppError } from '../../errors';
import { assertWorkspaceRole } from '../../middleware/workspace';
import {
  companyCreateSchema,
  companyListQuerySchema,
  companyUpdateSchema,
  isUuid,
} from '../schemas';
import { validationHook } from '../validation';
import * as companyService from '../../services/company.service';
import type { ApiEnv } from '../context';

export const companiesRouter = new Hono<ApiEnv>()
  // 路径参数守卫：非 uuid 直接 404，避免打到数据库报 500
  .use('/:id', async (c, next) => {
    if (!isUuid(c.req.param('id'))) throw AppError.notFound('资源不存在');
    await next();
  })
  .get('/', zValidator('query', companyListQuerySchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(await companyService.listCompanies(db, c.var.workspace.id, c.req.valid('query')));
  })
  .post('/', zValidator('json', companyCreateSchema, validationHook), async (c) => {
    const db = c.get('db');
    const company = await companyService.createCompany(
      db,
      c.var.workspace.id,
      c.req.valid('json'),
      c.var.profile.id,
    );
    return c.json(company, 201);
  })
  .get('/:id', async (c) => {
    const db = c.get('db');
    return c.json(await companyService.getCompany(db, c.var.workspace.id, c.req.param('id')));
  })
  .patch('/:id', zValidator('json', companyUpdateSchema, validationHook), async (c) => {
    const db = c.get('db');
    return c.json(
      await companyService.updateCompany(
        db,
        c.var.workspace.id,
        c.req.param('id'),
        c.req.valid('json'),
        c.var.profile.id,
      ),
    );
  })
  .delete('/:id', async (c) => {
    // 最小角色闸门：删除公司仅 owner|admin
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    const db = c.get('db');
    try {
      await companyService.deleteCompany(db, c.var.workspace.id, c.req.param('id'), c.var.profile.id);
    } catch (error) {
      if (isConstraintError(error, '23503', 'FK_contracts_workspace_company') ||
          isConstraintError(error, '23503', 'FK_contracts_workspace_opportunity_company')) {
        throw new AppError(409, '该公司有关联合同，不能删除');
      }
      throw error;
    }
    return c.json({ ok: true });
  });
