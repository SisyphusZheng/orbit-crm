'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  History,
  Mail,
  MailOpen,
  Pencil,
  PlusCircle,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { api, buildQuery } from '@/lib/api-client';
import { formatRelative } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import type { Activity, TargetType } from '@/lib/types';
import { RecordSection } from './record-section';

/**
 * 时间线事件图标：去彩。
 * 原先 5 种高饱和色（blue/amber/violet/emerald）在同一个列表里互相打架，
 * 且与阶段语义色无关。现在只保留两种语义：删除=destructive，其余一律弱化中性色，
 * 让「事件类型」靠图标形状区分，颜色只表达危险性。
 */
const ACTIVITY_ICON: Record<string, { Icon: typeof Pencil; className: string }> = {
  created: { Icon: PlusCircle, className: 'text-foreground' },
  updated: { Icon: Pencil, className: 'text-muted-foreground' },
  stage_changed: { Icon: ArrowRight, className: 'text-muted-foreground' },
  note_added: { Icon: StickyNote, className: 'text-muted-foreground' },
  task_created: { Icon: CheckCircle2, className: 'text-muted-foreground' },
  task_completed: { Icon: CheckCircle2, className: 'text-muted-foreground' },
  email_sent: { Icon: Mail, className: 'text-muted-foreground' },
  email_received: { Icon: MailOpen, className: 'text-muted-foreground' },
  deleted: { Icon: Trash2, className: 'text-destructive' },
};

export function RecordTimeline({ targetType, targetId }: { targetType: TargetType; targetId: string }) {
  const activitiesQuery = useQuery({
    queryKey: queryKeys.record.activities(targetType, targetId),
    queryFn: () => api<Activity[]>(`/activities${buildQuery({ targetType, targetId })}`),
  });

  return (
    <RecordSection title="时间线" count={activitiesQuery.data?.length}>
      {activitiesQuery.data?.length === 0 && (
        <EmptyState size="compact" icon={History} title="暂无动态" hint="记录创建、阶段变更与往来动作会留在这里。" />
      )}
      {activitiesQuery.isError && (
        <ErrorState
          title="时间线加载失败"
          message={activitiesQuery.error.message}
          onRetry={() => void activitiesQuery.refetch()}
          retrying={activitiesQuery.isFetching}
          className="py-4"
        />
      )}
      <div className="space-y-0">
        {activitiesQuery.data?.map((activity) => {
          const { Icon, className } = ACTIVITY_ICON[activity.type] ?? ACTIVITY_ICON.updated;
          return (
            <div key={activity.id} className="flex items-start gap-2.5 py-1.5">
              <Icon className={`mt-0.5 size-3.5 shrink-0 ${className}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug">{activity.title}</p>
                <p className="text-xs text-muted-foreground-weak">{formatRelative(activity.createdAt)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </RecordSection>
  );
}
