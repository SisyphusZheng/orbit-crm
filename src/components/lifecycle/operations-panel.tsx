'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorState } from '@/components/common/error-state';
import { EntityFormField } from '@/components/common/entity-form-field';
import { RecordLinkChip } from '@/components/records/record-links';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { formatDate, formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { signalFreshDays } from '@/server/domain/lifecycle-signals';
import type { getOperations } from '@/server/services/lifecycle-operations.service';
import { ActionForm, ActorField, DateField, TextField, fieldText, lifecyclePath } from './action-form';
import { LifecycleSection, Readouts } from './delivery-panel';

type Operations = Awaited<ReturnType<typeof getOperations>>;
type FormProps = { id: string; endpoint: string; detail: Operations };
const stateLabels = { current: '数据正常', decline: '使用下降', stale: '数据过期' } as const;
const sourceLabels = { manual: '人工登记', fixture: '测试样本' } as const;

function ScopeChanges({ id, endpoint, detail }: FormProps) {
  return (
    <LifecycleSection title="签后范围变更">
      {detail.scopeChanges.length === 0 && <p className="text-sm text-muted-foreground">暂无客户提出的范围变更。</p>}
      {detail.scopeChanges.map((change) => (
        <div key={change.id} className="space-y-3 border-t pt-3">
          <h3 className="text-sm font-semibold">{change.site} · {change.reference}</h3>
          <Readouts items={[
            ['提出日期', formatDate(change.occurredOn)], ['提出的范围', change.requestedScope],
            ['客户依据', change.evidence], ['登记人', change.recordedBy.name],
          ]} />
          {change.expansionOpportunityId ? (
            <RecordLinkChip targetType="opportunity" id={change.expansionOpportunityId}>{change.expansionName}</RecordLinkChip>
          ) : detail.canRecord && detail.expansions.length > 0 && (
            <ActionForm {...{ id, endpoint }} success="已关联独立扩容" submitLabel="关联独立扩容" variant="outline"
              input={(fields) => ({ action: 'link_expansion', changeId: change.id, saleId: fieldText(fields, 'saleId') })}>
              <ActorField label="独立扩容商机" name="saleId" actors={detail.expansions} />
            </ActionForm>
          )}
        </div>
      ))}
      {detail.canRecord && (
        <details className="space-y-3 border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium">登记客户提出的变更</summary>
          <ActionForm {...{ id, endpoint }} success="已登记范围变更" submitLabel="保存范围变更" input={(fields) => ({
            action: 'scope_change', reference: fieldText(fields, 'reference'), occurredOn: fieldText(fields, 'occurredOn'),
            site: fieldText(fields, 'site'), requestedScope: fieldText(fields, 'requestedScope'), evidence: fieldText(fields, 'evidence'),
          })}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="变更记录号" name="reference" maxLength={100} />
              <DateField label="客户提出日期" name="occurredOn" initial={detail.today} max={detail.today} />
              <TextField label="厂区" name="site" maxLength={160} />
            </div>
            <TextField label="提出的范围" name="requestedScope" maxLength={2000} multiline />
            <TextField label="客户依据" name="evidence" maxLength={1000} multiline />
          </ActionForm>
        </details>
      )}
    </LifecycleSection>
  );
}

function UsageSignals({ id, endpoint, detail }: FormProps) {
  const { source, canRecord, measurements } = detail;
  if (!source?.goLiveOn) return null;
  return (
    <LifecycleSection title={`${source.site}使用信号`}>
      <p className="text-sm text-muted-foreground">按同一来源比较最近两次活跃产线数。超过 {signalFreshDays} 天没有观测时标记为数据过期。</p>
      {measurements.length === 0 && <p className="text-sm text-muted-foreground">尚无活跃产线观测。</p>}
      {measurements.map(({ latest, previous, state }) => (
        <div className="space-y-3 border-t pt-3" key={latest.id}>
          <h3 className="text-sm font-medium">{latest.sourceName} · {sourceLabels[latest.sourceType]} · {stateLabels[state]}</h3>
          <Readouts items={[
            ['最近观测', `${latest.activeLines} 条产线 · ${formatDateTime(latest.observedAt)}`],
            ['同来源前次观测', previous ? `${previous.activeLines} 条产线 · ${formatDateTime(previous.observedAt)}` : '—'],
            ['来源记录号', latest.sourceRecord], ['观测凭据', latest.evidence],
          ]} />
          {state !== 'current' && canRecord && !detail.risks.some((risk) => risk.signalId === latest.id && risk.kind === state) && (
            <details className="space-y-3">
              <summary className="cursor-pointer text-sm font-medium">安排风险跟进</summary>
              <ActionForm {...{ id, endpoint }} submitLabel="保存跟进计划" success="已安排风险复查" input={(fields) => ({
                action: 'plan_followup', signalId: latest.id, kind: state, ownerId: fieldText(fields, 'ownerId'),
                cause: fieldText(fields, 'cause'), nextStep: fieldText(fields, 'nextStep'), reviewOn: fieldText(fields, 'reviewOn'),
              })}>
                <ActorField label="风险负责人" name="ownerId" actors={detail.owners} />
                <DateField label="计划复查日" name="reviewOn" initial={detail.today} min={detail.today} />
                <TextField label="原因或待验证判断" name="cause" maxLength={1000} multiline />
                <TextField label="跟进动作" name="nextStep" maxLength={1000} multiline />
              </ActionForm>
            </details>
          )}
        </div>
      ))}
      {canRecord && (
        <details className="space-y-3 border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium">登记使用信号</summary>
          <ActionForm {...{ id, endpoint }} submitLabel="保存观测" success="已登记使用信号" input={(fields) => ({
            action: 'record_signal', sourceType: fieldText(fields, 'sourceType'), sourceName: fieldText(fields, 'sourceName'),
            sourceRecord: fieldText(fields, 'sourceRecord'), observedAt: new Date(fieldText(fields, 'observedAt')).toJSON(),
            activeLines: Number(fieldText(fields, 'activeLines')), evidence: fieldText(fields, 'evidence'),
          })}>
            <div className="grid gap-3 sm:grid-cols-2">
              <EntityFormField label="来源类型" required>
                {(props) => (
                  <select {...props} name="sourceType" defaultValue="manual"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                    <option value="manual">人工登记</option>
                    <option value="fixture">本地测试样本</option>
                  </select>
                )}
              </EntityFormField>
              <TextField label="来源名称" name="sourceName" maxLength={100} />
              <TextField label="来源记录号" name="sourceRecord" maxLength={100} />
              <EntityFormField label="观测日期和时间（本地）" required>
                {(props) => <Input {...props} name="observedAt" type="datetime-local" />}
              </EntityFormField>
              <EntityFormField label="活跃产线数" required>
                {(props) => <Input {...props} name="activeLines" type="number" min={0} max={1000000} step={1} />}
              </EntityFormField>
            </div>
            <TextField label="使用信号凭据" name="evidence" maxLength={1000} multiline />
          </ActionForm>
        </details>
      )}
    </LifecycleSection>
  );
}

function RiskFollowups({ id, endpoint, detail }: FormProps) {
  if (!detail.risks.length) return null;
  return (
    <LifecycleSection title="客户风险跟进">
      {detail.risks.map((risk) => (
        <div key={risk.id} className="space-y-3 border-t pt-3">
          <h3 className="text-sm font-medium">{stateLabels[risk.kind]} · {risk.review ? '已复查' : '待复查'}</h3>
          <Readouts items={[
            ['风险依据', `${risk.signal.sourceName} · ${sourceLabels[risk.signal.sourceType]} · ${risk.signal.sourceRecord}`],
            ['触发观测', `${risk.signal.activeLines} 条产线 · ${formatDateTime(risk.signal.observedAt)}`],
            ['原因或待验证判断', risk.cause], ['风险负责人', risk.owner.name],
            ['后续行动', risk.nextStep], ['计划复查日', formatDate(risk.reviewOn)], ['判断登记人', risk.recordedBy.name],
          ]} />
          {risk.review ? <Readouts items={[
            ['实际复查日', formatDate(risk.review.on)], ['复查人', risk.review.by.name],
            ['复查结果', risk.review.outcome], ['复查凭据', risk.review.evidence],
          ]} /> : (risk.owner.id === detail.actorId || detail.canReviewAny) && (
            <details className="space-y-3">
              <summary className="cursor-pointer text-sm font-medium">登记实际复查</summary>
              <ActionForm {...{ id, endpoint }} submitLabel="保存复查结果" success="已登记复查结果" input={(fields) => ({
                action: 'complete_followup', riskId: risk.id, reviewedOn: fieldText(fields, 'reviewedOn'),
                evidence: fieldText(fields, 'evidence'), outcome: fieldText(fields, 'outcome'),
              })}>
                <DateField label="实际复查日" name="reviewedOn" initial={detail.today} max={detail.today} />
                <TextField label="复查结果" name="outcome" maxLength={1000} multiline />
                <TextField label="复查凭据" name="evidence" maxLength={1000} multiline />
              </ActionForm>
            </details>
          )}
        </div>
      ))}
    </LifecycleSection>
  );
}

export function OperationsPanel({ id }: { id: string }) {
  const endpoint = `${lifecyclePath(id)}/operations`;
  const query = useQuery({
    queryKey: queryKeys.contracts.operations(id),
    queryFn: ({ signal }) => api<Operations>(endpoint, { signal }),
    retry: false,
  });
  if (query.isPending) return <p role="status" className="text-sm text-muted-foreground">正在加载服务记录…</p>;
  if (query.isError) return <ErrorState title="服务记录加载失败" message={query.error.message} onRetry={() => void query.refetch()} />;

  const props = { id, endpoint, detail: query.data };
  return <>
    <ScopeChanges {...props} />
    <UsageSignals {...props} />
    <RiskFollowups {...props} />
  </>;
}
