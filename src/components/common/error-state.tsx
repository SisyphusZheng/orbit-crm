'use client';

import { Loader2, RotateCw, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';

export interface ErrorStateProps {
  /** 默认「加载失败」 */
  title?: string;
  /** 原始错误信息（来自 query.error.message），只做辅助说明 */
  message?: string | null;
  /** 传了才显示「重试」按钮 */
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}

/**
 * 统一错误态：图标 + 结论 + 原始错误 + 重试。
 * 替换现在各处「加载失败：xxx」的裸红字（无重试入口时用户只能刷整页）。
 */
export function ErrorState({
  title = '加载失败',
  message,
  onRetry,
  retrying = false,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="mb-1 flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive"
      >
        <TriangleAlert className="size-4" />
      </span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {message ? (
        <p className="max-w-[26rem] break-words text-xs text-muted-foreground-weak">{message}</p>
      ) : null}
      {onRetry ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3 h-8"
          disabled={retrying}
          aria-busy={retrying || undefined}
          onClick={onRetry}
        >
          {retrying ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RotateCw className="size-3.5" aria-hidden="true" />
          )}
          重试
        </Button>
      ) : null}
    </div>
  );
}
