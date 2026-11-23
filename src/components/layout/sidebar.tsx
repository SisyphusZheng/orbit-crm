'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Hexagon,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Star,
  Target,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ThemeToggle } from '@/components/common/theme-toggle';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { isSupabaseConfigured, signOutSupabase } from '@/lib/supabase';
import type { FavoriteItem, TargetType } from '@/lib/types';
import type { Me } from './app-shell';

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

  async function signOut() {
    await signOutSupabase();
    router.replace('/login');
  }

  const displayName = me?.name ?? me?.email ?? '';

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Hexagon className="size-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold">Orbit CRM</div>
          <div className="text-xs text-muted-foreground">销售工作台</div>
        </div>
      </div>

      <nav className="px-2">
        {NAV_ITEMS.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${
                active
                  ? 'bg-accent font-medium text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
              }`}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-6 flex-1 overflow-y-auto px-2">
        <div className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-muted-foreground">
          <Star className="size-3" />
          收藏
        </div>
        {favoritesQuery.data && favoritesQuery.data.length > 0 ? (
          <div className="space-y-0.5">
            {favoritesQuery.data.map((favorite) => (
              <Link
                key={favorite.id}
                href={`${ROUTE_FOR_TYPE[favorite.targetType]}?record=${favorite.targetId}`}
                className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
              >
                {favorite.targetType === 'company' && <Building2 className="size-3.5 shrink-0" />}
                {favorite.targetType === 'person' && <Users className="size-3.5 shrink-0" />}
                {favorite.targetType === 'opportunity' && <Target className="size-3.5 shrink-0" />}
                <span className="truncate">{favorite.name}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="px-3 py-1.5 text-xs text-muted-foreground-weak">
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
