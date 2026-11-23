import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';

export interface EmptyStateProps {
  /** 建议用 lucide 图标，size 由组件控制 */
  icon?: LucideIcon;
  title: string;
  /** 一句话说明「为什么空 / 下一步做什么」 */
  hint?: string;
  /** 主操作（一般是「新建 X」按钮，建议用 variant="outline"） */
  action?: React.ReactNode;
  /** compact：抽屉区块、看板空列等窄容器用，收紧留白与图标尺寸 */
  size?: 'default' | 'compact';
  className?: string;
}

/**
 * 统一空态：淡色圆底图标 + 标题 + 说明 + 描边操作。
 * 页面级用默认尺寸，抽屉内区块 / 看板空列用 size="compact"。
 * 替换散落在页面里的「还没有 X」「这里空空如也」等单行文本，让空态可引导。
 */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  size = 'default',
  className,
}: EmptyStateProps) {
  const compact = size === 'compact';

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-1 px-3 py-6' : 'gap-1.5 px-6 py-12',
        className,
      )}
    >
      {Icon ? (
        <span
          aria-hidden="true"
          className={cn(
            'mb-0.5 flex items-center justify-center rounded-full border border-border/60 bg-muted/50 text-muted-foreground',
            compact ? 'size-9' : 'size-12 bg-muted/60',
          )}
        >
          <Icon className={compact ? 'size-4' : 'size-5'} />
        </span>
      ) : null}
      <p className={cn('font-medium text-foreground', compact ? 'text-xs' : 'text-sm')}>{title}</p>
      {hint ? (
        <p
          className={cn(
            'max-w-[22rem] text-muted-foreground-weak',
            compact ? 'text-[11px] leading-relaxed' : 'text-xs',
          )}
        >
          {hint}
        </p>
      ) : null}
      {action ? <div className={compact ? 'mt-2' : 'mt-3'}>{action}</div> : null}
    </div>
  );
}
