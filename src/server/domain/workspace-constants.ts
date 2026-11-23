/**
 * 工作区（多租户）常量与角色定义。
 *
 * 默认工作区由迁移 002_workspaces.sql 创建，id/slug 必须与迁移文件保持一致；
 * 开发直通用户（全 0 UUID）是它的 owner。
 */
export const WORKSPACE_ROLES = ['owner', 'admin', 'member'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const DEFAULT_WORKSPACE_ID = '00000000-0000-4000-8000-0000000000aa';
export const DEFAULT_WORKSPACE_NAME = '默认工作区';
export const DEFAULT_WORKSPACE_SLUG = 'default';

export const DEV_USER_ID = '00000000-0000-0000-0000-000000000000';
export const DEV_USER_EMAIL = 'dev@local.crm';

export function isWorkspaceRole(value: string): value is WorkspaceRole {
  return (WORKSPACE_ROLES as readonly string[]).includes(value);
}
