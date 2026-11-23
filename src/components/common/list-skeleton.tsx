import { cn } from 'cn';
import { Skeleton } from '@/components/ui/skeleton';

export interface ListSkeletonProps {
  /** 行数，默认 6（与表格一屏行数接近，避免加载完成时高度跳变） */
  rows?: number;
  /** 行首是否有头像/勾选位 */
  withLeading?: boolean;
  /** 两行文本（标题 + 说明）还是单行 */
  lines?: 1 | 2;
  className?: string;
}

/**
 * 列表/看板卡加载骨架。
 * 目前项目里加载态三种写法混用（表格骨架、仪表盘骨架、以及「加载中…」纯文字），
 * 后续统一用这个：<ListSkeleton rows={6} />。
 */
export function ListSkeleton({
  rows = 6,
  withLeading = true,
  lines = 2,
  className,
}: ListSkeletonProps) {
  return (
    <div role="status" aria-live="polite" className={cn('space-y-2', className)}>
      <span className="sr-only">加载中…</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-lg border p-3"
          aria-hidden="true"
        >
          {withLeading ? <Skeleton className="size-6 shrink-0 rounded-md" /> : null}
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/3" />
            {lines === 2 ? <Skeleton className="h-3 w-1/2" /> : null}
          </div>
          <Skeleton className="h-3.5 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}
