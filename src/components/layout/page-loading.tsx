import { Skeleton } from '@/components/ui/skeleton';

/** 页面级加载骨架：用于 Suspense fallback / loading.tsx，保证首屏没有空白跳变 */
export function PageLoading({ title, rows = 6 }: { title?: string; rows?: number }) {
  return (
    <div className="mx-auto max-w-[90rem] space-y-6 px-4 py-5 sm:px-7 sm:py-7 xl:px-10">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          {title ? (
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          ) : (
            <Skeleton className="h-6 w-32" />
          )}
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton key={index} className="h-11 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
