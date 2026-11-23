'use client';

import { Building2, Target, User, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import type { TargetType } from '@/lib/types';

/** 目标类型 → 实体列表页路由（与各列表页 openRecord 的 ?record= 驱动一致） */
export const ENTITY_ROUTE: Record<TargetType, string> = {
  company: '/companies',
  person: '/people',
  opportunity: '/deals',
};

/** 目标类型 → 图标（与任务页 TARGET_ICON 同一套视觉语言） */
export const TARGET_ICON: Record<TargetType, LucideIcon> = {
  company: Building2,
  person: User,
  opportunity: Target,
};

/**
 * 跨记录跳转：沿用 ?record= URL 驱动，router.replace 到对应实体路由，
 * 分享语义不变；目标页挂载后按新 id 走 record.detail 查询，数据区自然刷新。
 */
export function useRecordNavigate() {
  const router = useRouter();
  return useCallback(
    (targetType: TargetType, id: string) => {
      router.replace(`${ENTITY_ROUTE[targetType]}?record=${id}`);
    },
    [router],
  );
}

/**
 * 关联记录 chip（商机字段区的公司/联系人等）：
 * 点击就地切到对应记录的抽屉，样式对齐 Badge 的圆角胶囊但走 button 语义（键盘可达）。
 */
export function RecordLinkChip({
  targetType,
  id,
  children,
}: {
  targetType: TargetType;
  id: string;
  children: React.ReactNode;
}) {
  const navigate = useRecordNavigate();
  const Icon = TARGET_ICON[targetType];
  return (
    <button
      type="button"
      onClick={() => navigate(targetType, id)}
      title={typeof children === 'string' ? children : undefined}
      className="inline-flex h-5 max-w-full cursor-pointer items-center gap-1 rounded-full border border-border px-2 text-xs font-medium transition-colors hover:bg-accent/60 hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="truncate">{children}</span>
    </button>
  );
}
