import { createMiddleware } from 'hono/factory';
import type { ApiEnv } from '../api/context';
import { isUuid } from '../api/schemas';
import { runtimeEnv } from '../env';
import { AppError } from '../errors';

export function readDemoAccountConfig() {
  const profileId = runtimeEnv('DEMO_PROFILE_ID')?.trim();
  const workspaceId = runtimeEnv('DEMO_WORKSPACE_ID')?.trim();
  if (!profileId && !workspaceId) return null;
  if (!profileId || !workspaceId || !isUuid(profileId) || !isUuid(workspaceId)) {
    throw new Error('DEMO_PROFILE_ID 和 DEMO_WORKSPACE_ID 必须同时配置为有效 UUID');
  }
  return { profileId: profileId.toLowerCase(), workspaceId: workspaceId.toLowerCase() };
}

export function demoWorkspaceForProfile(profileId: string) {
  const demo = readDemoAccountConfig();
  return demo?.profileId === profileId.toLowerCase() ? demo.workspaceId : null;
}

export function assertNonDemoAccount(demoWorkspaceId: string | null) {
  if (demoWorkspaceId) throw AppError.forbidden('演示账号无权执行此操作');
}

export const requireNonDemoAccount = createMiddleware<ApiEnv>(async (c, next) => {
  assertNonDemoAccount(c.var.demoWorkspaceId);
  await next();
});
