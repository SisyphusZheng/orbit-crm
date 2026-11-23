'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useState } from 'react';
import { Toaster } from '@/components/ui/sonner';

/**
 * 应用级 Provider。
 *
 * ThemeProvider（下一主题）：
 * - attribute="class" → 在 <html> 上挂 `dark` 类，globals.css 的 .dark token 与所有
 *   `dark:` 变体（shadcn 组件里的 30+ 处）才会一起生效；
 * - defaultTheme="system" + enableSystem → 默认跟随系统，用户手动切换后写 localStorage；
 * - disableTransitionOnChange → 切主题时不触发全局颜色过渡（避免整页闪一下）。
 * 切换器 UI 见 src/components/common/theme-toggle.tsx。
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster richColors position="bottom-right" />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
