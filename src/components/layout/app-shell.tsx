'use client';

import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, Orbit } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { api, ApiError, AUTH_UNAUTHORIZED_EVENT } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { isSupabaseConfigured } from '@/lib/supabase';
import { Sidebar } from './sidebar';

// ⌘K 面板（cmdk）不在首屏关键路径：按需加载，避免所有主页面首载多打包一个弹层依赖
const CommandPalette = dynamic(() => import('./command-palette').then((mod) => mod.CommandPalette), {
  ssr: false,
});

export interface Me {
  id: string;
  email: string;
  name: string | null;
}

/**
 * 应用壳：登录守卫（Supabase 模式）+ 侧边栏 + ⌘K 命令面板。
 *
 * 关键约束：children（页面内容）必须无条件渲染——/me 只影响侧边栏用户区，
 * 不能像旧实现那样在 isLoading 时整页返回加载态（否则首屏内容被 /me 串行阻塞）。
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [navigationOpen, setNavigationOpen] = useState(false);

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api<Me>('/me'),
    retry: false,
  });

  useEffect(() => {
    function goLogin() {
      if (isSupabaseConfigured) router.replace('/login');
    }
    // 任意 API 请求收到 401 时由 api-client 广播，这里统一走客户端路由跳转
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, goLogin);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, goLogin);
  }, [router]);

  useEffect(() => {
    // Supabase 模式下 /me 返回 401 说明会话无效，回登录页；本地演示直通模式不会出现 401
    if (meQuery.error instanceof ApiError && meQuery.error.status === 401 && isSupabaseConfigured) {
      router.replace('/login');
    }
  }, [meQuery.error, router]);

  const navigation = (
    <Sidebar
      me={meQuery.data ?? null}
      isLoading={meQuery.isPending}
      isError={Boolean(meQuery.error)}
      onRetry={() => void meQuery.refetch()}
    />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground md:flex-row">
      <a href="#workspace-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">跳至主内容</a>
      <div className="hidden w-56 shrink-0 md:block">{navigation}</div>
      <header className="flex h-14 shrink-0 items-center justify-between border-b bg-sidebar px-4 md:hidden">
        <span className="flex items-center gap-2 font-semibold"><Orbit className="size-5 text-primary" />Orbit CRM</span>
        <Sheet open={navigationOpen} onOpenChange={setNavigationOpen}>
          <SheetTrigger asChild><Button size="icon" variant="ghost" aria-label="打开工作区导航"><Menu /></Button></SheetTrigger>
          <SheetContent side="left" className="w-72 gap-0 p-0" aria-describedby={undefined}>
            <SheetTitle className="sr-only">工作区导航</SheetTitle>
            <div className="h-full pt-12 bg-sidebar" onClick={(event) => {
              if (event.target instanceof Element && event.target.closest('a, [data-open-search]')) setNavigationOpen(false);
            }}>{navigation}</div>
          </SheetContent>
        </Sheet>
      </header>
      <main id="workspace-content" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      <CommandPalette />
    </div>
  );
}
