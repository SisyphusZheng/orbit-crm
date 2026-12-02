'use client';

import type { ReactNode } from 'react';
import { RecordLinkChip } from '@/components/records/record-links';
import { formatDate } from '@/lib/format';
import type { DeliveryMilestone, HandoffVersion, LifecycleActor } from '@/server/domain/lifecycle';
import type { getDelivery } from '@/server/services/delivery.service';
import { ActionForm, ActorField, DateField, TextField, fieldText } from './action-form';

export type DeliveryDetail = Awaited<ReturnType<typeof getDelivery>>;

export function LifecycleSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Readouts({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {items.map(([label, detail]) => (
        <div key={label} className="min-w-0 space-y-1">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm whitespace-pre-wrap wrap-anywhere">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

function HandoffSummary({ handoff }: { handoff: HandoffVersion }) {
  const { input } = handoff;
  return (
    <Readouts items={[
      ['交付厂区', input.site],
      ['实施负责人', handoff.implementerName],
      ['客户验收人', <RecordLinkChip key={input.acceptanceContactId} id={input.acceptanceContactId} targetType="person">
        {handoff.acceptanceContactName}
      </RecordLinkChip>],
      ['计划上线', input.plannedGoLiveOn ? formatDate(input.plannedGoLiveOn) : '待确认'],
      ['已签合同范围', handoff.contractScope],
      ['签署依据', handoff.contractSigningEvidence],
      ['包含范围', input.includedScope],
      ['排除范围', input.excludedScope],
      ['计划日期依据', input.scheduleBasis],
      ['未决问题', input.openQuestions],
      ['提交记录', `${handoff.submittedBy.name} · ${formatDate(handoff.submittedAt)}`],
      ...(handoff.decidedBy ? [['处理记录', `${handoff.decidedBy.name} · ${formatDate(handoff.decidedAt)}`] as const] : [])
        .map(([label, value]): [string, ReactNode] => [label, value]),
      ...(handoff.feedback ? [['退回意见', handoff.feedback] as [string, ReactNode]] : []),
    ]} />
  );
}

function SubmitHandoff({
  id, previous, implementers, contacts,
}: { id: string; previous: HandoffVersion | undefined; implementers: LifecycleActor[]; contacts: LifecycleActor[] }) {
  const initial = previous?.input;
  if (!contacts.length) {
    return <p className="text-sm text-muted-foreground">请先在客户公司下创建联系人，再指定客户验收人。</p>;
  }

  return (
    <ActionForm
      id={id}
      title={previous ? '修订交接资料' : undefined}
      submitLabel={previous ? '重新提交交接' : '提交交接'}
      success="交接已提交"
      input={(fields) => ({
        action: 'submit',
        expectedVersion: previous?.version ?? 0,
        implementerId: fieldText(fields, 'implementerId'),
        acceptanceContactId: fieldText(fields, 'acceptanceContactId'),
        site: fieldText(fields, 'site'),
        includedScope: fieldText(fields, 'includedScope'),
        excludedScope: fieldText(fields, 'excludedScope'),
        plannedGoLiveOn: fieldText(fields, 'plannedGoLiveOn') || null,
        scheduleBasis: fieldText(fields, 'scheduleBasis'),
        openQuestions: fieldText(fields, 'openQuestions'),
      })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="交付厂区" name="site" initial={initial?.site} maxLength={160} />
        <ActorField label="实施负责人" name="implementerId" actors={implementers} initial={initial?.implementerId} />
        <ActorField label="客户验收人" name="acceptanceContactId" actors={contacts} initial={initial?.acceptanceContactId} />
        <DateField label="计划上线日期" name="plannedGoLiveOn" initial={initial?.plannedGoLiveOn} required={false} />
        <TextField label="包含范围" name="includedScope" initial={initial?.includedScope} maxLength={2000} multiline />
        <TextField label="排除范围" name="excludedScope" initial={initial?.excludedScope} maxLength={2000} multiline />
        <TextField label="计划日期依据或待确认项" name="scheduleBasis" initial={initial?.scheduleBasis} maxLength={1000} multiline />
        <TextField label="未决问题" name="openQuestions" initial={initial?.openQuestions} maxLength={1000} multiline />
      </div>
    </ActionForm>
  );
}

function Milestone({ id, kind, value, canRecord, today, goLive }: {
  id: string; kind: 'go_live' | 'customer_acceptance'; value: DeliveryMilestone | null;
  canRecord: boolean; today: string; goLive: DeliveryMilestone | null;
}) {
  const isGoLive = kind === 'go_live';
  const title = isGoLive ? '实际上线' : '客户验收';
  if (value) {
    return (
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <Readouts items={[
          ['日期', formatDate(value.on)], ['来源凭据', value.evidence],
          ['登记人', value.recordedBy.name], ['登记时间', formatDate(value.recordedAt)],
        ]} />
      </div>
    );
  }

  return canRecord && (isGoLive || goLive) ? (
    <ActionForm
      id={id}
      title={title}
      submitLabel={`登记${title}`}
      success={`已登记${title}`}
      input={(fields) => ({ action: kind, on: fieldText(fields, 'on'), evidence: fieldText(fields, 'evidence') })}
    >
      <DateField label={`${title}日期`} initial={today} min={isGoLive ? undefined : goLive?.on} max={today} />
      <TextField label={isGoLive ? '实际上线来源' : '客户确认来源'} name="evidence" maxLength={1000} multiline />
    </ActionForm>
  ) : <p className="text-sm text-muted-foreground">{isGoLive ? '待登记实际上线' : '待客户验收'}</p>;
}

export function DeliveryPanel({ id, detail }: { id: string; detail: DeliveryDetail }) {
  const {
    versions, project, implementers, contacts, canSubmit, canDecide, canRecordMilestone, canRecordValueReview, today,
  } = detail;
  const [latest, ...previous] = versions;
  return (
    <>
      <LifecycleSection title="实施交接">
        {latest && (
          <div className="space-y-4">
            <h3 className="text-sm font-medium">
              第 {latest.version} 版 · {latest.decision === 'accepted' ? '已接单' : latest.decision === 'returned' ? '已退回' : '待实施接单'}
            </h3>
            <HandoffSummary handoff={latest} />
          </div>
        )}
        {!latest && !canSubmit && <p className="text-sm text-muted-foreground">暂未提交交接。</p>}
        {canSubmit && (
          <SubmitHandoff key={latest?.version ?? 0} {...{ id, implementers, contacts }} previous={latest} />
        )}
        {canDecide && latest && (
          <div className="space-y-4 border-t pt-4">
            <ActionForm id={id} submitLabel="接单并创建项目" success="已接单"
              input={() => ({ action: 'accept', version: latest.version })} />
            <ActionForm id={id} title="退回销售补充资料" submitLabel="退回交接" success="已退回交接" variant="outline"
              input={(fields) => ({ action: 'return', version: latest.version, feedback: fieldText(fields, 'feedback') })}>
              <TextField label="退回意见" name="feedback" maxLength={1000} multiline />
            </ActionForm>
          </div>
        )}
        {previous.map((version) => (
          <details key={version.version} className="space-y-3 border-t pt-3">
            <summary className="cursor-pointer text-sm font-medium">第 {version.version} 版 · 已退回</summary>
            <HandoffSummary handoff={version} />
          </details>
        ))}
      </LifecycleSection>
      {project && (
        <LifecycleSection title={project.acceptance ? '项目已验收' : project.goLive ? '项目已上线 · 待客户验收' : '实施项目'}>
          <p className="text-xs text-muted-foreground">项目编号 {project.id}</p>
          <Milestone id={id} kind="go_live" value={project.goLive} canRecord={canRecordMilestone} today={today} goLive={project.goLive} />
          <div className="border-t pt-4">
            <Milestone id={id} kind="customer_acceptance" value={project.acceptance} canRecord={canRecordMilestone} today={today} goLive={project.goLive} />
          </div>
        </LifecycleSection>
      )}
      {project?.acceptance && (
        <LifecycleSection title="价值回访">
          {project.valueReview ? (
            <Readouts items={[
              ['回访日期', formatDate(project.valueReview.on)], ['价值观察', project.valueReview.result],
              ['证据来源', project.valueReview.evidence], ['后续行动', project.valueReview.nextStep],
              ['登记人', project.valueReview.recordedBy.name],
            ]} />
          ) : canRecordValueReview ? (
            <ActionForm id={id} submitLabel="登记价值回访" success="已登记价值回访"
              input={(fields) => ({
                action: 'value_review', on: fieldText(fields, 'on'), result: fieldText(fields, 'result'),
                evidence: fieldText(fields, 'evidence'), nextStep: fieldText(fields, 'nextStep'),
              })}>
              <DateField label="回访日期" initial={today} min={project.acceptance.on} max={today} />
              <TextField label="价值观察" name="result" maxLength={2000} multiline />
              <TextField label="证据来源" name="evidence" maxLength={1000} multiline />
              <TextField label="后续行动" name="nextStep" maxLength={1000} multiline />
            </ActionForm>
          ) : <p className="text-sm text-muted-foreground">待登记价值回访。</p>}
        </LifecycleSection>
      )}
    </>
  );
}
