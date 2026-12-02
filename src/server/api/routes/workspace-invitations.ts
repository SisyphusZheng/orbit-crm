import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { invitationAcceptSchema, invitationCreateSchema } from '../../domain/workspace-invitation';
import { requireNonDemoAccount } from '../../middleware/demo-account';
import { assertWorkspaceRole } from '../../middleware/workspace';
import { acceptInvitation, createInvitation } from '../../services/workspace-invitation.service';
import type { ApiEnv } from '../context';
import { validationHook } from '../validation';

export const workspaceInvitationsRouter = new Hono<ApiEnv>()
  .post('/', requireNonDemoAccount, zValidator('json', invitationCreateSchema, validationHook), async (c) => {
    assertWorkspaceRole(c.var.workspaceRole, ['owner', 'admin']);
    const { email } = c.req.valid('json');
    return c.json(await createInvitation(c.var.db, c.var.workspace.id, c.var.profile.id, email), 201);
  })
  .post('/accept', requireNonDemoAccount, zValidator('json', invitationAcceptSchema, validationHook), async (c) =>
    c.json(await acceptInvitation(c.var.db, c.var.profile, c.req.valid('json').token)),
  );
