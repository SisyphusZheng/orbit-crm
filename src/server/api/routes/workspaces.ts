import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { assertWorkspaceRole } from '../../middleware/workspace';
import { createWorkspace, listWorkspacesForUser } from '../../services/workspace.service';
import { workspaceCreateSchema } from '../schemas';
import { validationHook } from '../validation';
import type { ApiEnv } from '../context';

/**
 * 工作区（多租户）：
 * - GET  /api/workspaces → 当前用户可见工作区 [{id,name,slug,role}]（无需工作区上下文）
 * - POST /api/workspaces → 新建 + 自动种 7 个默认阶段 + owner membership（需当前工作区 owner|admin）
 */
export const workspacesRouter = new Hono<ApiEnv>()
  .get('/', async (c) => {
    const db = c.get('db');
    return c.json(await listWorkspacesForUser(db, c.var.profile.id));
  })
  .post('/', zValidator('json', workspaceCreateSchema, validationHook), async (c) => {
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    const db = c.get('db');
    const workspace = await createWorkspace(db, c.var.profile.id, c.req.valid('json').name);
    return c.json(workspace, 201);
  });
