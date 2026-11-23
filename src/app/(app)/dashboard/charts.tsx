'use client';

import type { CSSProperties } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell as ChartCell,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/common/empty-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatAmount } from '@/lib/format';
import type { DashboardStats, PipelineBucket, StageDistribution } from '@/lib/types';

const CHART_MARGIN = { top: 4, right: 8, left: 8, bottom: 0 };

/**
 * 图表颜色：一律走 globals.css 的 --chart-* / --stage-* token（亮暗各一套），
 * 不再从 DB 的 stage.color 取十六进制——那样同一张图里会同时出现 7 个高饱和色。
 */
const AXIS_TICK = { fill: 'var(--muted-foreground)', fontSize: 12 } as const;
const GRID_STROKE = 'var(--border)';

/** recharts 默认 tooltip 是白底黑字（DefaultTooltipContent 内写死 #fff），暗色下会弹出一块白 */
const TOOLTIP_STYLE: CSSProperties = {
  background: 'var(--popover)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--popover-foreground)',
  boxShadow: '0 8px 24px rgb(0 0 0 / 0.16)',
};
const TOOLTIP_LABEL_STYLE: CSSProperties = { color: 'var(--muted-foreground)', marginBottom: 2 };
const TOOLTIP_ITEM_STYLE: CSSProperties = { color: 'var(--popover-foreground)' };

function PipelineAmountCard({ data }: { data: PipelineBucket[] }) {
  const total = data.reduce((sum, bucket) => sum + bucket.amount, 0);
  const summary = data.map((bucket) => `${bucket.name} ${formatAmount(bucket.amount)}`).join('，');

  return (
    <Card className="lg:col-span-3">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">管道金额分布（按阶段）</CardTitle>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <EmptyState title="还没有管道金额" hint="创建商机并分配阶段后，这里会显示各阶段金额分布。" className="py-16" />
        ) : (
          <div role="img" aria-label={`管道金额分布柱状图：${summary}`}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={AXIS_TICK} interval={0} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  width={64}
                  tickFormatter={(value: number) =>
                    value >= 10000 ? `${Math.round(value / 10000)}万` : String(value)
                  }
                />
                <ChartTooltip
                  formatter={(value) => [formatAmount(Number(value)), '金额']}
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  cursor={{ fill: 'var(--accent)', opacity: 0.4 }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={44} fill="var(--chart-1)">
                  {data.map((stage) => (
                    <ChartCell key={stage.stageId} fill="var(--chart-1)" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MonthlyTrendCard({ data }: { data: DashboardStats['monthly'] }) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  const summary = data.map((item) => `${item.month} ${item.count} 个`).join('，');

  return (
    <Card className="lg:col-span-2">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">近 6 个月新增商机数</CardTitle>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <EmptyState title="近 6 个月暂无新增商机" hint="新商机创建后会按月统计到这里。" className="py-16" />
        ) : (
          <div role="img" aria-label={`近 6 个月新增商机数柱状图：${summary}`}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  minTickGap={16}
                  tickFormatter={(value: string) => {
                    const text = String(value);
                    const month = text.includes('-') ? text.split('-')[1] : text;
                    return `${Number(month)}月`;
                  }}
                />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={30} />
                <ChartTooltip
                  formatter={(value) => [`${Number(value)} 个`, '新增商机']}
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  cursor={{ fill: 'var(--accent)', opacity: 0.4 }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} fill="var(--chart-2)" maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StageDistributionCard({ data }: { data: StageDistribution[] }) {
  const summary = data.map((stage) => `${stage.name} ${stage.count} 个`).join('，');

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">阶段分布（商机数，不含终态）</CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          按当前所处阶段的存量商机数；是分布快照，不是阶段转化率。
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <EmptyState
            title="没有可统计的阶段"
            hint="阶段分布只统计非终态阶段的存量商机（不含赢单/输单），不代表阶段间转化率。"
            className="py-12"
          />
        ) : (
          <div role="img" aria-label={`阶段分布条形图（存量商机，非转化率）：${summary}`}>
            <ResponsiveContainer width="100%" height={Math.max(180, data.length * 44)}>
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 32, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} />
                <YAxis
                  type="category"
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  width={92}
                  tick={AXIS_TICK}
                />
                <ChartTooltip
                  formatter={(value) => [`${Number(value)} 个`, '存量商机数（非转化率）']}
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  cursor={{ fill: 'var(--accent)', opacity: 0.4 }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={22} fill="var(--chart-1)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * 仪表盘图表区（recharts 单独分包，next/dynamic 懒加载）：
 * recharts 曾占 /dashboard 首载 416KB uncompressed（约 116KB gzip），移出关键路径后
 * KPI 与文字信息可以先渲染。
 */
export function DashboardCharts({
  pipeline,
  monthly,
  stageDistribution,
}: {
  pipeline: PipelineBucket[];
  monthly: DashboardStats['monthly'];
  stageDistribution: StageDistribution[];
}) {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-5">
        <PipelineAmountCard data={pipeline} />
        <MonthlyTrendCard data={monthly} />
      </div>
      <StageDistributionCard data={stageDistribution} />
    </>
  );
}
