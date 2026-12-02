'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  ChevronDown,
  Clock,
  FileText,
  LayoutDashboard,
  Orbit,
  ListTodo,
  LogOut,
  Plus,
  Search,
  Sparkles,
  Target,
  Users,
  UserPlus,
  UserRoundCog,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from '@/components/common/theme-toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { isSupabaseConfigured, signOutSupabase } from '@/lib/supabase';
import type { FavoriteItem, TargetType } from '@/lib/types';
import type { WorkspaceSummary } from '@/lib/workspace-selection';
import type { Me } from './app-shell';
import { requestOpenCommandPalette } from './command-palette-events';

const NAV_ITEMS = [
  { href: '/dashboard', label: '仪表盘', icon: LayoutDashboard },
  { href: '/companies', label: '公司', icon: Building2 },
  { href: '/people', label: '联系人', icon: Users },
  { href: '/leads', label: '线索', icon: Sparkles },
  { href: '/deals', label: '商机', icon: Target },
  { href: '/contracts', label: '合同台账', icon: FileText },
  { href: '/tasks', label: '任务', icon: ListTodo },
] as const;

/** 收藏目标 → 页面路由 */
const ROUTE_FOR_TYPE: Record<TargetType, string> = {
  company: '/companies',
  person: '/people',
  opportunity: '/deals',
};

export function Sidebar({
  me,
  workspaces,
  active,
  onSwitch,
  onCreate,
  onInvite,
  onManageMembers,
  onManageClock,
}: {
  me: Me;
  workspaces: WorkspaceSummary[];
  active: WorkspaceSummary;
  onSwitch: (workspaceId: string) => void;
  onCreate: () => void;
  onInvite: () => void;
  onManageMembers: () => void;
  onManageClock: () => void;
}) {
  const pathname = usePathname();

  const favoritesQuery = useQuery({
    queryKey: queryKeys.favorites,
    queryFn: () => api<FavoriteItem[]>('/favorites'),
  });

  async function signOut() {
    await signOutSupabase();
    window.location.replace('/login');
  }

  const displayName = me.name ?? me.email;

  return (
    <aside className="orbit-sidebar flex h-full w-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* workspace 切换器：当前工作区 + 头像首字母 + chevron（Twenty 式顶部） */}
      <div className="px-2 pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Orbit CRM ${active.name}，选择工作区`}
              className="flex w-full items-center gap-2 rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
                <Orbit className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-base font-semibold">Orbit CRM</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {active.name}
                </span>
              </span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
              工作区
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup value={active.id} onValueChange={onSwitch}>
              {workspaces.map((workspace) => (
                <DropdownMenuRadioItem key={workspace.id} value={workspace.id} textValue={workspace.name}>
                  <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-semibold">
                    {Array.from(workspace.name)[0]}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {active.role !== 'member' && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onCreate}><Plus aria-hidden="true" />新建工作区</DropdownMenuItem>
                <DropdownMenuItem onSelect={onInvite}><UserPlus aria-hidden="true" />邀请成员</DropdownMenuItem>
                <DropdownMenuItem onSelect={onManageMembers}><UserRoundCog aria-hidden="true" />成员管理</DropdownMenuItem>
                <DropdownMenuItem onSelect={onManageClock}><Clock aria-hidden="true" />业务时区</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* 搜索入口：打开 ⌘K 命令面板，保持快捷键行为不变 */}
        <button
          type="button"
          data-open-search
          onClick={requestOpenCommandPalette}
          title="搜索记录（⌘K）"
          className="mt-0.5 flex h-8 w-full items-center gap-2 rounded-[6px] px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-left">搜索记录</span>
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
                    ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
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
            <div className="truncate text-xs font-medium">{displayName}</div>
            <div className="truncate text-xs text-muted-foreground">
              {isSupabaseConfigured ? me.email : '本地演示模式'}
            </div>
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
