import { cn } from 'cn';

export interface RecordSectionProps {
  title: string;
  /** 条目数：只传数字，展示为标题后的弱化小字 */
  count?: number;
  /** 标题右侧操作（目前未用，留给区块级操作） */
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * 记录详情里的统一区块：标题 + 顶部细线 + 内容。
 * 字段区之后的「关联 / 备注 / 任务 / 邮件 / 时间线」都套这一层，
 * 保证抽屉里的节奏一致，而不是每个区块各写一套标题样式。
 */
export function RecordSection({ title, count, action, children, className }: RecordSectionProps) {
  return (
    <section className={cn('border-t border-border/70 pt-4', className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">
          {title}
          {count !== undefined ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
          ) : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}
