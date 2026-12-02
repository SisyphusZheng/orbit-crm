import type { WorkspaceRole } from '@/server/domain/workspace-constants';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  timeZone?: string;
}

const selectionKey = (profileId: string) => `orbit-workspace:${profileId}`;

export function resolveWorkspace(
  workspaces: WorkspaceSummary[],
  requestedId: string | null,
  savedId: string | null,
): WorkspaceSummary | null {
  return workspaces.find(({ id }) => id === requestedId)
    ?? workspaces.find(({ id }) => id === savedId)
    ?? workspaces[0]
    ?? null;
}

export function restoreWorkspace(profileId: string, workspaces: WorkspaceSummary[]) {
  const url = new URL(window.location.href);
  const requestedId = url.searchParams.get('workspace');
  let savedId = null;
  try {
    savedId = window.sessionStorage.getItem(selectionKey(profileId));
  } catch {
    // 隐私设置可以禁用存储；此时 URL 仍能指定工作区。
  }
  const workspace = resolveWorkspace(workspaces, requestedId, savedId);
  const previousId = requestedId ?? savedId;
  const entryPath = workspaceEntryPath(url.pathname);
  const redirecting = Boolean(previousId && previousId !== workspace?.id && (
    entryPath !== url.pathname || url.searchParams.has('record') || requestedId
  ));
  if (workspace) storeWorkspace(profileId, workspace.id);
  if (redirecting) window.location.replace(entryPath);
  return { workspace, redirecting };
}

export function switchWorkspaceDocument(profileId: string, workspaceId: string, entry?: string) {
  const url = new URL(window.location.href);
  url.pathname = workspaceEntryPath(entry ?? url.pathname);
  url.search = '';
  url.hash = '';
  if (!storeWorkspace(profileId, workspaceId)) url.searchParams.set('workspace', workspaceId);
  // 跨工作区使用新文档，让在途回调和客户端状态与新空间隔离。
  window.location.replace(url);
}

export function workspaceEntryPath(pathname: string): string {
  // 工作区导航使用一级路径。二级路径可能含有切换前的记录标识。
  return pathname.split('/').slice(0, 2).join('/') || '/';
}

function storeWorkspace(profileId: string, workspaceId: string): boolean {
  try {
    window.sessionStorage.setItem(selectionKey(profileId), workspaceId);
    return true;
  } catch {
    return false;
  }
}
