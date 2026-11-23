'use client';

import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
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

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar
        me={meQuery.data ?? null}
        isLoading={meQuery.isPending}
        isError={Boolean(meQuery.error)}
        onRetry={() => void meQuery.refetch()}
      />
      <main className="flex-1 overflow-y-auto">{children}</main>
      <CommandPalette />
    </div>
  );
}
