import { ThemeToggle } from '@/components/common/theme-toggle';
import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="auth-page"><div className="absolute right-5 top-5"><ThemeToggle /></div>
      <div className="auth-card w-full max-w-md space-y-4 rounded-xl border bg-card p-8">
        <h1 className="text-3xl font-semibold">页面未找到</h1>
        <p className="text-sm text-muted-foreground">请检查链接，或返回工作区继续。</p>
        <Link href="/dashboard" className="text-sm font-medium text-primary hover:underline">
          回到仪表盘
        </Link>
      </div>
    </main>
  );
}
