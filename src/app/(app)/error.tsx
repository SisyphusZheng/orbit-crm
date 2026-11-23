'use client';

import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** 应用内错误边界：保留侧边栏壳，只替换页面内容 */
export default function AppSectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-5 text-destructive" />
        <h1 className="text-lg font-semibold">页面渲染失败</h1>
      </div>
      <pre className="max-h-48 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
        {error.message || '未知错误'}
        {error.digest ? `\n(digest: ${error.digest})` : ''}
      </pre>
      <Button onClick={reset}>
        <RotateCcw className="size-4" />
        重试
      </Button>
    </div>
  );
}
