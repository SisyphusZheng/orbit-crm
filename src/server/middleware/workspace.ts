import { createMiddleware } from 'hono/factory';
import { IsNull } from 'typeorm';
import { isUuid } from '../api/schemas';
import type { ApiEnv } from '../api/context';
import { repository } from '../db/executor';
import { isWorkspaceRole, type WorkspaceRole } from '../domain/workspace-constants';
import { runtimeEnv } from '../env';
import { Membership } from '../entities/membership';
import { Workspace } from '../entities/workspace';
import { AppError } from '../errors';
import { ensureDebugMembership } from '../services/workspace.service';

/**
 * 调试上下文开关（严格 fail-closed）：只有显式 `APP_ENV=development` 才认
 * `X-Debug-Profile-Id` / `X-Debug-Role`；生产/未显式声明时完全不读取这两个头。
 */
export function isDebugContextEnabled(): boolean {
  return runtimeEnv('APP_ENV') === 'development';
}

function parseDebugRole(raw: string | undefined): WorkspaceRole | null {
  if (!raw) return null;
  if (!isWorkspaceRole(raw)) throw AppError.badRequest('X-Debug-Role 非法');
  return raw;
}

/** 角色闸门：不属于 allowed 的角色一律 403。 */
export function assertWorkspaceRole(
  role: WorkspaceRole,
  allowed: readonly WorkspaceRole[],
): void {
  if (!allowed.includes(role)) throw AppError.forbidden('当前工作区角色无权执行该操作');
}

/** 身份与邀请接受也适用于尚未加入工作区的账号。 */
function isWorkspaceContextExempt(path: string, method: string): boolean {
  if (path.startsWith('/api/webhooks/')) return true;
  if (path === '/api/me') return true;
  if (method === 'POST' && path === '/api/workspace-invitations/accept') return true;
  return method === 'GET' && path === '/api/workspaces';
}

/**
 * 工作区上下文中间件（auth 之后）：
 * - X-Workspace-Id 指定工作区；缺省取当前用户第一个 membership；
 * - 无 membership → 403（调试头按需补默认工作区成员关系，仅 APP_ENV=development）；
 * - 头指向非本人工作区 → 403；
 * - 注入 c.var.workspace / c.var.workspaceRole。
 */
export const workspaceMiddleware = createMiddleware<ApiEnv>(async (c, next) => {
  if (isWorkspaceContextExempt(c.req.path, c.req.method)) {
    await next();
    return;
  }

  const db = c.get('db');
  const profile = c.get('profile');
  const demoWorkspaceId = c.var.demoWorkspaceId;
  const debugEnabled = !demoWorkspaceId && isDebugContextEnabled();
  const debugProfileId = debugEnabled ? c.req.header('x-debug-profile-id') : undefined;
  const debugRole = debugEnabled ? parseDebugRole(c.req.header('x-debug-role')) : null;

  const memberships = await repository(db, Membership).find({
    where: {
      userId: profile.id,
      disabledAt: IsNull(),
      ...(demoWorkspaceId ? { workspaceId: demoWorkspaceId } : {}),
    },
    order: { createdAt: 'ASC' },
  });

  let membership = memberships[0];
  if (!membership) {
    if (debugEnabled && debugProfileId && debugRole) {
      membership = await ensureDebugMembership(db, profile.id, debugRole);
    } else {
      throw AppError.forbidden('当前账号未加入任何工作区');
    }
  }

  const requestedHeader = c.req.header('x-workspace-id');
  const requestedWorkspaceId = demoWorkspaceId ? requestedHeader?.toLowerCase() : requestedHeader;
  let workspaceId = membership.workspaceId;
  if (requestedWorkspaceId) {
    if (!isUuid(requestedWorkspaceId)) throw AppError.badRequest('X-Workspace-Id 非法');
    const owned = memberships.find((item) => item.workspaceId === requestedWorkspaceId);
    if (!owned && membership.workspaceId !== requestedWorkspaceId) {
      throw AppError.forbidden('无权访问该工作区');
    }
    workspaceId = requestedWorkspaceId;
    if (owned) membership = owned;
  }

  const workspace = await repository(db, Workspace).findOneBy({ id: workspaceId });
  if (!workspace) throw new AppError(500, '工作区数据缺失');

  c.set('workspace', workspace);
  // 调试角色只影响当前请求上下文，不落库；生产环境永远不会进这个分支（见 isDebugContextEnabled）
  c.set('workspaceRole', debugRole ?? membership.role);
  await next();
});
