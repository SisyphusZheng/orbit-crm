import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';

export interface EmptyStateProps {
  /** 建议用 lucide 图标，size 由组件控制 */
  icon?: LucideIcon;
  title: string;
  /** 一句话说明「为什么空 / 下一步做什么」 */
  hint?: string;
  /** 主操作（一般是「新建 X」按钮） */
  action?: React.ReactNode;
  className?: string;
}

/**
 * 统一空态：图标 + 标题 + 说明 + 主操作。
 * 替换散落在页面里的「还没有 X」「这里空空如也」等单行文本，让空态可引导。
 */
export function EmptyState({ icon: Icon, title, hint, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center',
        className,
      )}
    >
      {Icon ? (
        <span
          aria-hidden="true"
          className="mb-1 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <Icon className="size-4" />
        </span>
      ) : null}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint ? <p className="max-w-[22rem] text-xs text-muted-foreground-weak">{hint}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
