'use client';

import Link from 'next/link';
import { RecordLinkChip } from '@/components/records/record-links';
import { StageChip } from '@/components/records/stage-chip';
import { formatAmount, formatDate, formatRelative } from '@/lib/format';
import { lostReasonLabel } from '@/lib/lost-reasons';
import { personName, type Company, type Opportunity, type Person, type TargetType } from '@/lib/types';
import type { AnyRecord } from './record-types';

interface Field {
  label: string;
  value: React.ReactNode;
}

/** 按实体类型生成字段网格；商机的复盘字段（输单原因/关闭时间）按有无值展示 */
function fieldsOf(record: AnyRecord, targetType: TargetType): Field[] {
  if (targetType === 'company') {
    const company = record as Company;
    return [
      { label: '域名', value: company.domain ?? '—' },
      { label: '行业', value: company.industry ?? '—' },
      { label: '电话', value: company.phone ?? '—' },
      { label: '网站', value: company.website ?? '—' },
      { label: '地址', value: company.address ?? '—' },
      { label: '规模', value: company.employees ? `${company.employees} 人` : '—' },
      { label: '创建于', value: formatRelative(company.createdAt) },
    ];
  }
  if (targetType === 'person') {
    const person = record as Person;
    return [
      { label: '邮箱', value: person.email ?? '—' },
      { label: '电话', value: person.phone ?? '—' },
      { label: '职位', value: person.jobTitle ?? '—' },
      { label: '所属公司', value: person.company?.name ?? '—' },
      { label: '创建于', value: formatRelative(person.createdAt) },
    ];
  }
  const opportunity = record as Opportunity;
  const fields: Field[] = [
    { label: '金额', value: formatAmount(opportunity.amount) },
    {
      label: '阶段',
      value: opportunity.stage ? <StageChip stage={opportunity.stage} /> : '—',
    },
    // 公司/联系人渲染为可点击 chip：点击切换到对应记录，把商机接回业务链条
    {
      label: '公司',
      value: opportunity.company ? (
        <RecordLinkChip targetType="company" id={opportunity.company.id}>
          {opportunity.company.name}
        </RecordLinkChip>
      ) : (
        '—'
      ),
    },
    {
      label: '主要联系人',
      value: opportunity.contact ? (
        <RecordLinkChip targetType="person" id={opportunity.contact.id}>
          {personName(opportunity.contact)}
        </RecordLinkChip>
      ) : (
        '—'
      ),
    },
    { label: '预计成交', value: formatDate(opportunity.expectedCloseDate) },
    { label: '创建于', value: formatRelative(opportunity.createdAt) },
  ];
  if (opportunity.owner) {
    fields.push({ label: '负责人', value: opportunity.owner.name ?? opportunity.owner.email });
  }
  if (opportunity.sourceLead) {
    fields.push({
      label: '来源线索',
      value: <Link className="text-primary underline hover:no-underline" href={`/leads?record=${opportunity.sourceLead.id}`}>
        {opportunity.sourceLead.title}
      </Link>,
    });
  }
  fields.push({
    label: '需求与试点',
    value: <Link className="text-primary underline hover:no-underline" href={`/deals/${opportunity.id}/discovery`}>查看采购角色与试点</Link>,
  });
  if (opportunity.discovery?.nextDecision) {
    fields.push({
      label: '下一决策',
      value: [opportunity.discovery.nextDecision, opportunity.discovery.nextDecisionOn].filter(Boolean).join(' · '),
    });
  }
  if (opportunity.lostReason) {
    fields.push({ label: '输单原因', value: lostReasonLabel(opportunity.lostReason) });
  }
  if (opportunity.closedAt) {
    fields.push({ label: '关闭于', value: formatRelative(opportunity.closedAt) });
  }
  return fields;
}

export function RecordFields({
  detail,
  targetType,
}: {
  detail: AnyRecord | undefined;
  targetType: TargetType;
}) {
  if (!detail) {
    return (
      <section className="grid grid-cols-2 gap-x-8 gap-y-4">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="space-y-1.5">
            <div className="h-2.5 w-12 animate-pulse rounded bg-muted" />
            <div className="h-3.5 w-24 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </section>
    );
  }
  return (
    <section className="grid grid-cols-2 gap-x-8 gap-y-4">
      {fieldsOf(detail, targetType).map((field) => {
        const isEmpty = field.value === '—';
        return (
          <div key={field.label} className="min-w-0">
            {/* 标签弱化、值为主：中文标签不做 uppercase/tracking-wide（对 CJK 无效且会把字距拉散） */}
            <div className="text-xs text-muted-foreground">{field.label}</div>
            <div
              className={`mt-0.5 truncate text-sm leading-snug ${isEmpty ? 'text-muted-foreground-weak' : 'text-foreground'}`}
              title={typeof field.value === 'string' ? field.value : undefined}
            >
              {field.value}
            </div>
          </div>
        );
      })}
    </section>
  );
}
