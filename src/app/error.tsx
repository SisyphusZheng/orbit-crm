'use client';

import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-destructive" />
            <CardTitle>页面出错了</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            当前页面渲染失败，可以重试或回到仪表盘。错误信息：
          </p>
          <pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs text-muted-foreground">
            {error.message || '未知错误'}
            {error.digest ? `\n(digest: ${error.digest})` : ''}
          </pre>
          <div className="flex gap-2">
            <Button onClick={reset}>
              <RotateCcw className="size-4" />
              重试
            </Button>
            <Button variant="outline" asChild>
              <Link href="/dashboard">回到仪表盘</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
