import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md space-y-4 rounded-xl border bg-card p-8 text-center shadow-sm">
        <p className="text-4xl font-semibold tabular-nums">404</p>
        <p className="text-sm text-muted-foreground">页面不存在或已被删除。</p>
        <Link href="/dashboard" className="text-sm font-medium text-primary hover:underline">
          回到仪表盘
        </Link>
      </div>
    </div>
  );
}
