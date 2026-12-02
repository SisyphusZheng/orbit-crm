import {
  Building2,
  LayoutDashboard,
  ListTodo,
  Target,
  Users,
  type LucideIcon,
} from 'lucide-react';

/**
 * 标题 → 图标兜底：任务/仪表盘等页面仍按旧签名调用 PageHeader，
 * 这里统一补齐类型图标，避免每个调用点重复传参。
 */
const TITLE_ICONS: Record<string, LucideIcon> = {
  仪表盘: LayoutDashboard,
  公司: Building2,
  联系人: Users,
  商机: Target,
  任务: ListTodo,
};

export function PageHeader({
  title,
  description,
  actions,
  icon,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** 标题前的 16px 类型图标；不传时按 title 取 TITLE_ICONS */
  icon?: LucideIcon;
}) {
  const Icon = icon ?? TITLE_ICONS[title];

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b pb-5">
      <div className="flex min-w-0 items-start gap-2">
        {Icon ? (
          <Icon className="mt-2 size-5 shrink-0 text-primary" aria-hidden="true" />
        ) : null}
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
