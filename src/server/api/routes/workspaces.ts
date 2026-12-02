import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { workspaceTimeZoneSchema } from '../../domain/workspace-clock';
import { memberOffboardSchema } from '../../domain/workspace-offboarding';
import { requireNonDemoAccount } from '../../middleware/demo-account';
import { assertWorkspaceRole } from '../../middleware/workspace';
import { offboardMember } from '../../services/workspace-offboarding.service';
import { createWorkspace, listWorkspaceMembers, listWorkspacesForUser, updateWorkspaceTimeZone } from '../../services/workspace.service';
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
    return c.json(await listWorkspacesForUser(db, c.var.profile.id, c.var.demoWorkspaceId));
  })
  .get('/members', async (c) => c.json(await listWorkspaceMembers(c.var.db, c.var.workspace.id)))
  .patch('/time-zone', requireNonDemoAccount, zValidator('json', workspaceTimeZoneSchema, validationHook), async (c) => {
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    return c.json(await updateWorkspaceTimeZone(c.var.db, c.var.workspace.id, c.req.valid('json').timeZone));
  })
  .post('/members/offboard', requireNonDemoAccount, zValidator('json', memberOffboardSchema, validationHook), async (c) => {
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    return c.json(await offboardMember(c.var.db, c.var.workspace.id, c.var.profile.id, c.req.valid('json')));
  })
  .post('/', requireNonDemoAccount, zValidator('json', workspaceCreateSchema, validationHook), async (c) => {
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    const db = c.get('db');
    const workspace = await createWorkspace(db, c.var.profile.id, c.req.valid('json').name);
    return c.json(workspace, 201);
  });
