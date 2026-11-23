'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Check,
  ChevronDown,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Search,
  Target,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/common/theme-toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { isSupabaseConfigured, signOutSupabase } from '@/lib/supabase';
import type { FavoriteItem, TargetType } from '@/lib/types';
import type { Me } from './app-shell';
import { requestOpenCommandPalette } from './command-palette-events';

const NAV_ITEMS = [
  { href: '/dashboard', label: '仪表盘', icon: LayoutDashboard },
  { href: '/companies', label: '公司', icon: Building2 },
  { href: '/people', label: '联系人', icon: Users },
  { href: '/deals', label: '商机', icon: Target },
  { href: '/tasks', label: '任务', icon: ListTodo },
] as const;

/** 收藏目标 → 页面路由 */
const ROUTE_FOR_TYPE: Record<TargetType, string> = {
  company: '/companies',
  person: '/people',
  opportunity: '/deals',
};

interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: 'owner' | 'admin' | 'member';
}

const FALLBACK_WORKSPACE: WorkspaceSummary = {
  id: 'default',
  name: '默认工作区',
  slug: 'default',
  role: 'owner',
};

/** 工作区头像首字母（中文取第一个字，英文取首字母大写） */
function workspaceInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? 'O';
}

export function Sidebar({
  me,
  isLoading = false,
  isError = false,
  onRetry,
}: {
  me: Me | null;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const favoritesQuery = useQuery({
    queryKey: queryKeys.favorites,
    queryFn: () => api<FavoriteItem[]>('/favorites'),
  });

  const workspacesQuery = useQuery({
    // queryKeys 注册表未收录 workspace（属于壳层只读数据），这里就近声明固定 key
    queryKey: ['workspaces'] as const,
    queryFn: () => api<WorkspaceSummary[]>('/workspaces'),
    retry: false,
  });

  const workspaces = workspacesQuery.data ?? [];
  const currentWorkspace = workspaces[0] ?? FALLBACK_WORKSPACE;

  async function signOut() {
    await signOutSupabase();
    router.replace('/login');
  }

  function switchWorkspace(workspace: WorkspaceSummary) {
    if (workspace.id === currentWorkspace.id) return;
    // 切换租户需要把 workspaceId 写进全站请求头并失效所有查询，属于下一轮能力
    toast.info('工作区切换即将开放', {
      description: `当前仍保持在「${currentWorkspace.name}」`,
    });
  }

  const displayName = me?.name ?? me?.email ?? '';

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* workspace 切换器：当前工作区 + 头像首字母 + chevron（Twenty 式顶部） */}
      <div className="px-2 pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`切换工作区（当前：${currentWorkspace.name}）`}
              className="flex w-full items-center gap-2 rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
                {workspaceInitial(currentWorkspace.name)}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold">{currentWorkspace.name}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  Orbit CRM · 销售工作台
                </span>
              </span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
              工作区
            </DropdownMenuLabel>
            {workspacesQuery.isPending ? (
              <DropdownMenuItem disabled>加载中…</DropdownMenuItem>
            ) : workspaces.length === 0 ? (
              <DropdownMenuItem disabled>暂无可用工作区</DropdownMenuItem>
            ) : (
              workspaces.map((workspace) => (
                <DropdownMenuItem
                  key={workspace.id}
                  className="gap-2"
                  onSelect={() => switchWorkspace(workspace)}
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-semibold">
                    {workspaceInitial(workspace.name)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                  {workspace.id === currentWorkspace.id ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              ))
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled>新建工作区（即将支持）</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* 搜索入口：打开 ⌘K 命令面板，保持快捷键行为不变 */}
        <button
          type="button"
          onClick={requestOpenCommandPalette}
          aria-label="打开命令面板（⌘K）"
          className="mt-0.5 flex h-8 w-full items-center gap-2 rounded-[6px] px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-left">搜索…</span>
          <kbd className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-sans text-[10px] leading-none text-muted-foreground-weak">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="mt-4">
        <div className="px-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground-weak">
          工作区
        </div>
        <nav className="space-y-0.5 px-2">
          {NAV_ITEMS.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-[6px] px-2 text-sm transition-colors ${
                  active
                    ? 'bg-accent font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                <item.icon
                  className={`size-4 shrink-0 ${active ? 'text-primary' : ''}`}
                  aria-hidden="true"
                />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-5 flex-1 overflow-y-auto px-2">
        <div className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground-weak">
          收藏
        </div>
        {favoritesQuery.data && favoritesQuery.data.length > 0 ? (
          <div className="space-y-0.5">
            {favoritesQuery.data.map((favorite) => (
              <Link
                key={favorite.id}
                href={`${ROUTE_FOR_TYPE[favorite.targetType]}?record=${favorite.targetId}`}
                className="flex h-8 items-center gap-2 rounded-[6px] px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {favorite.targetType === 'company' && <Building2 className="size-3.5 shrink-0" />}
                {favorite.targetType === 'person' && <Users className="size-3.5 shrink-0" />}
                {favorite.targetType === 'opportunity' && <Target className="size-3.5 shrink-0" />}
                <span className="truncate">{favorite.name}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="px-2 py-1.5 text-xs text-muted-foreground-weak">
            {favoritesQuery.isLoading ? '加载中…' : '打开任意记录详情即可收藏'}
          </p>
        )}
      </div>

      <div className="border-t p-3">
        <div className="flex items-center gap-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
            {displayName ? displayName.slice(0, 1).toUpperCase() : '?'}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            {isLoading ? (
              <>
                <div className="h-3 w-24 animate-pulse rounded bg-muted" />
                <div className="mt-1.5 h-2.5 w-16 animate-pulse rounded bg-muted" />
              </>
            ) : isError ? (
              <>
                <div className="truncate text-xs font-medium">用户信息加载失败</div>
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-0.5 text-xs text-primary hover:underline"
                >
                  重试
                </button>
              </>
            ) : (
              <>
                <div className="truncate text-xs font-medium">{displayName || '未登录'}</div>
                <div className="text-xs text-muted-foreground">
                  {!isSupabaseConfigured ? '本地演示模式' : me?.email}
                </div>
              </>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            <ThemeToggle />
            {isSupabaseConfigured && (
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="退出登录"
                title="退出登录"
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
