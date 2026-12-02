'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EntityFormField } from '@/components/common/entity-form-field';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { DateField, TextField, fieldText } from '@/components/lifecycle/action-form';
import { LifecycleSection } from '@/components/lifecycle/delivery-panel';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { listMinutesSuggestions } from '@/server/services/ai-suggestion.service';
import { MinutesForm, SuggestionCard, minutesEndpoint } from './suggestion-card';

export function MinutesWorkspace({ opportunityId }: { opportunityId: string }) {
  const endpoint = minutesEndpoint(opportunityId);
  const query = useQuery({
    queryKey: queryKeys.deals.suggestions(opportunityId),
    queryFn: ({ signal }) => api<Awaited<ReturnType<typeof listMinutesSuggestions>>>(endpoint, { signal }),
    retry: false,
  });

  if (query.isPending) return <PageLoading title="纪要建议" />;

  return (
    <PageContainer>
      <PageHeader title="纪要建议" description={query.data?.opportunity.name}
        actions={<Button asChild variant="outline"><Link href={`/deals?record=${encodeURIComponent(opportunityId)}`}>回到商机</Link></Button>} />
      {query.isError ? (
        <ErrorState title="纪要建议加载失败" message={query.error.message} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,1fr)_minmax(0,2fr)]">
          <LifecycleSection title="提交纪要">
            {query.data.opportunity.companyId ? (
              <MinutesForm opportunityId={opportunityId} endpoint={endpoint} label="生成纪要建议" style="default"
                input={(data) => ({
                  mode: fieldText(data, 'mode'),
                  sourceReference: fieldText(data, 'sourceReference'),
                  occurredOn: fieldText(data, 'occurredOn'),
                  sourceText: String(data.get('sourceText') ?? ''),
                  authorized: data.get('authorized') === 'on',
                })}>
                <TextField label="来源编号或存档名" name="sourceReference" maxLength={160} />
                <DateField label="纪要日期" name="occurredOn" initial={query.data.today} max={query.data.today} />
                <TextField label="纪要原文" name="sourceText" maxLength={12000} multiline />
                <EntityFormField label="整理方式" required>
                  {(props) => (
                    <select {...props} name="mode" defaultValue="manual"
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <option value="manual">手工整理</option>
                      <option value="fixture">模拟提取（按已标注字段）</option>
                      {query.data.localModelAvailable && <option value="local_model">已配置的本地模型</option>}
                    </select>
                  )}
                </EntityFormField>
                <label className="flex items-start gap-2 text-sm">
                  <input className="mt-0.5 size-4" type="checkbox" required name="authorized" />
                  我已获授权在本工作区处理这份纪要
                </label>
              </MinutesForm>
            ) : <p className="text-sm text-muted-foreground">请先为商机关联客户公司。</p>}
          </LifecycleSection>
          <div className="min-w-0 space-y-4">
            {query.data.suggestions.map((suggestion) => (
              <SuggestionCard key={suggestion.id} opportunityId={opportunityId} suggestion={suggestion}
                simulationAvailable={query.data.simulationAvailable} />
            ))}
            {!query.data.suggestions.length && <p className="text-sm text-muted-foreground">该商机暂无纪要建议。</p>}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
