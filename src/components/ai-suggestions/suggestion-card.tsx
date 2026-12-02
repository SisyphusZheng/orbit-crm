'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EntityFormField } from '@/components/common/entity-form-field';
import { EventList } from '@/components/common/event-list';
import { TextField, fieldText } from '@/components/lifecycle/action-form';
import { Readouts } from '@/components/lifecycle/delivery-panel';
import { api, jsonBody } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { SUGGESTION_FIELD_LABELS, SUGGESTION_MODE_LABELS } from '@/server/domain/ai-suggestion';
import type { MinutesSuggestion, getMinutesSuggestion } from '@/server/services/ai-suggestion.service';

export function minutesEndpoint(id: string) {
  return `/opportunities/${encodeURIComponent(id)}/suggestions`;
}

export function MinutesForm({ opportunityId, endpoint, label, input, children, style = 'outline' }: {
  opportunityId: string;
  endpoint: string;
  label: string;
  input: (fields: FormData) => object;
  children?: ReactNode;
  style?: 'default' | 'outline';
}) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (body: object) => api(endpoint, { method: 'POST', ...jsonBody(body) }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.deals.all }),
        client.invalidateQueries({ queryKey: queryKeys.record.detail('opportunity', opportunityId) }),
        client.invalidateQueries({ queryKey: queryKeys.record.activities('opportunity', opportunityId) }),
      ]);
      toast.success('已保存');
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate(input(new FormData(event.currentTarget)));
  }
  return (
    <form method="post" aria-label={label} className="space-y-3" onSubmit={submit}>
      {children}
      {mutation.isError && <p className="text-sm text-destructive" role="alert">{mutation.error.message}</p>}
      <Button type="submit" variant={style} disabled={mutation.isPending}>{mutation.isPending ? '正在保存…' : label}</Button>
    </form>
  );
}

const statusLabels = { pending: '待确认', clarification: '待澄清', approved: '已确认', rejected: '已驳回' } as const;
const actionLabels = { approve: '确认', reject: '驳回', revise: '修订' } as const;
const fields = ['requirement', 'nextDecision'] as const;

function ReviewForms({ opportunityId, suggestion }: { opportunityId: string; suggestion: MinutesSuggestion }) {
  const endpoint = `${minutesEndpoint(opportunityId)}/${suggestion.id}/decision`;
  const props = { opportunityId, endpoint };
  return (
    <div className="space-y-4 border-t pt-4">
      {suggestion.status === 'pending' && (
        <MinutesForm {...props} label="确认并更新商机" style="default"
          input={() => ({ action: 'approve', revision: suggestion.revision })} />
      )}
      <details className="space-y-3">
        <summary className="cursor-pointer text-sm font-medium">修订建议</summary>
        <MinutesForm {...props} label="保存修订" input={(data) => ({
          action: 'revise', revision: suggestion.revision, changes: fields.flatMap((field) => {
            const after = fieldText(data, field);
            const quote = fieldText(data, `${field}Quote`);
            return after || quote ? [{ field, after, quote }] : [];
          }),
        })}>
          <p className="text-sm text-muted-foreground">每项保留一条逐字引用。将某项的内容和引用清空即可移除。</p>
          {fields.map((field) => {
            const previous = suggestion.changes.find((change) => change.field === field);
            return (
              <div key={field} className="grid gap-3 sm:grid-cols-2">
                <OptionalEditor label={SUGGESTION_FIELD_LABELS[field]} name={field} initial={previous?.after} max={field === 'requirement' ? 2000 : 500} />
                <OptionalEditor label={`${SUGGESTION_FIELD_LABELS[field]}原文引用`} name={`${field}Quote`} initial={previous?.quote} max={5000} />
              </div>
            );
          })}
        </MinutesForm>
      </details>
      <details className="space-y-3">
        <summary className="cursor-pointer text-sm font-medium">驳回建议</summary>
        <MinutesForm {...props} label="确认驳回" input={(data) => ({
          action: 'reject', revision: suggestion.revision, reason: fieldText(data, 'reason'),
        })}>
          <TextField label="驳回原因" name="reason" maxLength={1000} multiline />
        </MinutesForm>
      </details>
    </div>
  );
}

function OptionalEditor({ label, name, initial, max }: { label: string; name: string; initial?: string; max: number }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium" htmlFor={id}>{label}</label>
      <textarea id={id} name={name} defaultValue={initial} maxLength={max} rows={2}
        className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
    </div>
  );
}

function CardReplay({ opportunityId, suggestion }: { opportunityId: string; suggestion: MinutesSuggestion }) {
  return (
    <details className="space-y-3 border-t pt-4">
      <summary className="cursor-pointer text-sm font-medium">飞书卡片预览与回放（本地模拟）</summary>
      <div className="space-y-2 rounded-md border bg-muted/30 p-3">
        <p className="text-sm font-medium">确认纪要建议 · 第 {suggestion.revision} 版</p>
        <p className="text-xs text-muted-foreground">{suggestion.sourceReference} · {statusLabels[suggestion.status]}</p>
        {suggestion.changes.map((change) => (
          <p key={change.field} className="text-sm wrap-anywhere">{SUGGESTION_FIELD_LABELS[change.field]} · {change.after}</p>
        ))}
      </div>
      <MinutesForm opportunityId={opportunityId} endpoint={`${minutesEndpoint(opportunityId)}/${suggestion.id}/replay`}
        label="回放确认事件" input={(data) => ({
          eventId: fieldText(data, 'eventId'),
          decision: { revision: Number(data.get('revision')), action: 'approve' },
        })}>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="模拟事件编号" name="eventId" maxLength={80} />
          <EntityFormField label="模拟卡片版本" required>
            {(props) => <Input {...props} type="number" min={1} step={1} name="revision" defaultValue={suggestion.revision} />}
          </EntityFormField>
        </div>
      </MinutesForm>
    </details>
  );
}

function SuggestionHistory({ opportunityId, suggestion }: { opportunityId: string; suggestion: MinutesSuggestion }) {
  const history = useQuery({
    queryKey: queryKeys.deals.suggestion(opportunityId, suggestion.id),
    queryFn: ({ signal }) => api<Awaited<ReturnType<typeof getMinutesSuggestion>>>(
      `${minutesEndpoint(opportunityId)}/${suggestion.id}`, { signal },
    ),
    enabled: suggestion.revision > 1,
  });
  if (suggestion.revision === 1) return null;
  return (
    <details className="space-y-2 border-t pt-3">
      <summary className="cursor-pointer text-sm font-medium">处理记录</summary>
      {history.isError && <p role="alert" className="text-sm text-destructive">{history.error.message}</p>}
      <EventList items={(history.data?.history ?? []).map(({ actor, createdAt, input, channel, priorState, result }) => ({
        id: result.revision,
        title: <>{formatDate(createdAt)} · {actor.name} · {actionLabels[input.action]}第 {input.revision} 版 · {channel === 'web' ? '网页' : '本地模拟卡片'}</>,
        detail: <>
          {input.action === 'reject' && <p className="text-muted-foreground wrap-anywhere">{input.reason}</p>}
          {input.action === 'revise' && priorState.changes.map((change) => (
            <p className="text-muted-foreground wrap-anywhere" key={change.field}>{SUGGESTION_FIELD_LABELS[change.field]}原建议 · {change.after}</p>
          ))}
        </>,
      }))} />
    </details>
  );
}

export function SuggestionCard({ opportunityId, suggestion, simulationAvailable }: {
  opportunityId: string; suggestion: MinutesSuggestion; simulationAvailable: boolean;
}) {
  const heading = useId();
  return (
    <article aria-labelledby={heading} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div>
        <h2 id={heading} className="text-lg font-semibold wrap-anywhere">{suggestion.sourceReference}</h2>
        <p className="text-sm text-muted-foreground">
          {formatDate(suggestion.occurredOn)} · {SUGGESTION_MODE_LABELS[suggestion.mode]} · 第 {suggestion.revision} 版 · {statusLabels[suggestion.status]}
        </p>
      </div>
      {suggestion.clarification && <p className="text-sm">{suggestion.clarification}</p>}
      {suggestion.changes.map((change) => (
        <section key={change.field} className="space-y-2">
          <h3 className="text-sm font-medium">{SUGGESTION_FIELD_LABELS[change.field]}</h3>
          <Readouts items={[[ '修改前', suggestion.beforeValues[change.field] ?? '—' ], [ '建议值', change.after ], [ '纪要原文引用', change.quote ]]} />
        </section>
      ))}
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm font-medium">查看已授权的纪要原文</summary>
        <blockquote className="text-sm whitespace-pre-wrap wrap-anywhere">{suggestion.sourceText}</blockquote>
      </details>
      {(suggestion.status === 'pending' || suggestion.status === 'clarification') && (
        <ReviewForms key={suggestion.revision} opportunityId={opportunityId} suggestion={suggestion} />
      )}
      {simulationAvailable && <CardReplay opportunityId={opportunityId} suggestion={suggestion} />}
      <SuggestionHistory opportunityId={opportunityId} suggestion={suggestion} />
    </article>
  );
}
