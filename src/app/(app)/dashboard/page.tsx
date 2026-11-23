'use client';

import { useQuery } from '@tanstack/react-query';
import { Building2, ListTodo, Target, Timer, Trophy, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { StageChip } from '@/components/records/stage-chip';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import { formatAmount } from '@/lib/format';
import { lostReasonLabel } from '@/lib/lost-reasons';
import { queryKeys } from '@/lib/query-keys';
import type { DashboardStats, StageDistribution } from '@/lib/types';
import { cn } from '@/lib/utils';

// recharts 不在首屏关键路径：图表按需加载，避免 /dashboard 首载多打包 400KB+
const DashboardCharts = dynamic(() => import('./charts').then((mod) => mod.DashboardCharts), {
  ssr: false,
  loading: () => <ChartSkeleton />,
});

const KPI_CONFIG = [
  { key: 'companies', label: '公司', icon: Building2, route: '/companies' },
  { key: 'people', label: '联系人', icon: Users, route: '/people' },
  { key: 'openOpportunities', label: '进行中商机', icon: Target, route: '/deals' },
  { key: 'openTasks', label: '待办任务', icon: ListTodo, route: '/tasks' },
] as const;

function ChartSkeleton() {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-5">
        <Skeleton className="h-[340px] rounded-xl lg:col-span-3" />
        <Skeleton className="h-[340px] rounded-xl lg:col-span-2" />
      </div>
      <Skeleton className="h-[260px] rounded-xl" />
    </>
  );
}

export default function DashboardPage() {
  const router = useRouter();

  const statsQuery = useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: () => api<DashboardStats>('/dashboard'),
  });

  if (statsQuery.isPending) {
    return (
      <PageContainer>
        <div className="h-10" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-28 rounded-xl" />
          ))}
        </div>
        <ChartSkeleton />
      </PageContainer>
    );
  }

  if (statsQuery.isError) {
    return (
      <PageContainer>
        <PageHeader title="仪表盘" description="销售概况与管道复盘" />
        <ErrorState
          title="统计数据加载失败"
          message={statsQuery.error.message}
          onRetry={() => void statsQuery.refetch()}
          retrying={statsQuery.isFetching}
        />
      </PageContainer>
    );
  }

  const stats = statsQuery.data;
  // 契约字段容错：后端未返回时按空态渲染，不阻塞 KPI/图表
  const pipeline = stats.pipeline ?? [];
  const monthly = stats.monthly ?? [];
  // 兼容窗口：后端 B 项把 funnel 改名为 stageDistribution 前后都能渲染，落地后可删 fallback
  const stageDistribution: StageDistribution[] =
    stats.stageDistribution ?? (stats as { funnel?: StageDistribution[] }).funnel ?? [];
  const topOpen = stats.topOpen ?? [];
  const winRate = Number.isFinite(stats.winRate) ? stats.winRate : 0;
  const lostReasons = stats.lostReasons ?? [];
  const avgStageDays = Number.isFinite(stats.avgStageDays) ? stats.avgStageDays : 0;
  const avgClosedDays = Number.isFinite(stats.avgClosedDays) ? stats.avgClosedDays : 0;
  // 契约用 0 表示「无已成交商机」，展示层按无数据处理
  const avgClosedDaysLabel = avgClosedDays > 0 ? `${avgClosedDays} 天` : '—';
  // winRate 契约是 0–1 的小数，展示前夹到 [0,1] 再转百分比
  const winRatePercent = Math.round(Math.min(1, Math.max(0, winRate)) * 100);

  return (
    <PageContainer>
      <PageHeader title="仪表盘" description="销售概况与管道复盘" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {KPI_CONFIG.map((item) => (
          <Card
            key={item.key}
            role="button"
            tabIndex={0}
            aria-label={`${item.label}：${stats.counts[item.key] ?? 0}，查看列表`}
            className="cursor-pointer transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            onClick={() => router.push(item.route)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                router.push(item.route);
              }
            }}
          >
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex size-10 items-center justify-center rounded-lg bg-muted" aria-hidden="true">
                <item.icon className="size-5 text-muted-foreground" />
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums">{stats.counts[item.key] ?? 0}</div>
                <div className="text-xs text-muted-foreground">{item.label}</div>
              </div>
            </CardContent>
          </Card>
        ))}
        <Card aria-label={`平均成交周期：${avgClosedDaysLabel}`}>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex size-10 items-center justify-center rounded-lg bg-muted" aria-hidden="true">
              <Timer className="size-5 text-muted-foreground" />
            </div>
            <div>
              <div className="text-2xl font-semibold tabular-nums">{avgClosedDaysLabel}</div>
              <div className="text-xs text-muted-foreground">平均成交周期</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="业务行动摘要">
        <button
          type="button"
          onClick={() => router.push('/deals')}
          className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40"
        >
          <span className="text-sm text-muted-foreground">管道总额</span>
          <span className="text-base font-semibold tabular-nums">{formatAmount(stats.pipelineTotalAmount)}</span>
        </button>
        <button
          type="button"
          onClick={() => router.push('/deals')}
          className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40"
        >
          <span className="text-sm text-muted-foreground">本月成交</span>
          <span className="text-base font-semibold tabular-nums">
            {stats.wonThisMonthCount} 单 · {formatAmount(stats.wonThisMonthAmount)}
          </span>
        </button>
        <button
          type="button"
          onClick={() => router.push('/deals')}
          className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40"
        >
          <span className="text-sm text-muted-foreground">7 天内到期</span>
          <span className={cn('text-base font-semibold tabular-nums', stats.dueSoonOpportunities > 0 && 'text-amber-500')}>
            {stats.dueSoonOpportunities} 个商机
          </span>
        </button>
        <button
          type="button"
          onClick={() => router.push('/tasks')}
          className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40"
        >
          <span className="text-sm text-muted-foreground">逾期任务</span>
          <span className={cn('text-base font-semibold tabular-nums', stats.overdueTasks > 0 && 'text-red-500')}>
            {stats.overdueTasks} 个
          </span>
        </button>
      </div>

      <DashboardCharts pipeline={pipeline} monthly={monthly} stageDistribution={stageDistribution} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Trophy className="size-4 text-stage-won" aria-hidden="true" />
              赢单率与阶段效率
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="text-2xl font-semibold tabular-nums">{winRatePercent}%</div>
                <div className="text-xs text-muted-foreground">赢单率</div>
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums">{stats.counts.openOpportunities}</div>
                <div className="text-xs text-muted-foreground">进行中商机</div>
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums">{avgStageDays} 天</div>
                <div className="text-xs text-muted-foreground">平均阶段停留（在途）</div>
              </div>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={`赢单率 ${winRatePercent}%`}
            >
              <div
                className="h-full rounded-full bg-stage-won transition-all"
                style={{ width: `${winRatePercent}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground-weak">
              赢单率 = 赢单数 / (赢单数 + 输单数)，全期口径；平均阶段停留只统计在途商机；
              平均成交周期 = 已成交商机（赢单/输单）从建单到关闭的平均天数。
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">输单原因分布</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {lostReasons.length === 0 ? (
              <EmptyState title="还没有输单记录" hint="商机进入输单阶段时记录原因，这里会汇总分布。" className="py-10" />
            ) : (
              lostReasons.map((item) => {
                const max = Math.max(...lostReasons.map((entry) => entry.count), 1);
                return (
                  <div key={item.reason} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">{lostReasonLabel(item.reason)}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{item.count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-destructive/70"
                        style={{ width: `${(item.count / max) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">金额最高的进行中商机</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {topOpen.length === 0 ? (
            <EmptyState title="还没有进行中的商机" hint="去商机页新建，或把已有商机推进到非终态阶段。" className="py-10" />
          ) : (
            topOpen.map((opportunity) => (
              <div
                key={opportunity.id}
                role="button"
                tabIndex={0}
                aria-label={`打开商机「${opportunity.name}」详情`}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                onClick={() => router.push(`/deals?record=${opportunity.id}`)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    router.push(`/deals?record=${opportunity.id}`);
                  }
                }}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{opportunity.name}</p>
                  <p className="text-xs text-muted-foreground">{opportunity.company?.name ?? '无归属公司'}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {opportunity.stage && <StageChip stage={opportunity.stage} />}
                  <span className="text-sm font-semibold tabular-nums">
                    {formatAmount(opportunity.amount)}
                  </span>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
