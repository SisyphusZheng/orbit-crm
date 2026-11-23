'use client';

import { ChevronRight } from 'lucide-react';
import { avatarColor, formatAmount, formatDate } from '@/lib/format';
import { personName, type Company, type Opportunity, type Person, type TargetType } from '@/lib/types';
import { StageChip } from '@/components/records/stage-chip';
import { useRecordNavigate } from './record-links';
import type { AnyRecord } from './record-types';

/**
 * 详情接口比列表多返回的关联数据（GET /companies/:id 带 relations: people +
 * opportunities(stage)，GET /people/:id 带 opportunities(stage)）。
 * types.ts 本轮归另一代理，故在这里定义局部接口。
 */
interface CompanyDetail extends Company {
  people?: Person[];
  opportunities?: Opportunity[];
}

interface PersonDetail extends Person {
  opportunities?: Opportunity[];
}

/** 区块标题：与「备注/任务/邮件」同款式，关联类区块带条目数 */
function SectionHeader({ label, count }: { label: string; count?: number }) {
  return (
    <h3 className="text-sm font-medium">
      {label}
      {count !== undefined && (
        <span className="ml-1 font-normal text-muted-foreground-weak tabular-nums">{count}</span>
      )}
    </h3>
  );
}

/** 可点击关联行：hover/焦点样式对齐表格行（cursor + bg-accent/60），点击跨记录切换 */
function RelatedRow({
  targetType,
  id,
  children,
}: {
  targetType: TargetType;
  id: string;
  children: React.ReactNode;
}) {
  const navigate = useRecordNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(targetType, id)}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {children}
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground-weak" aria-hidden="true" />
    </button>
  );
}

function PersonRow({ person }: { person: Person }) {
  const meta = [person.jobTitle, person.email].filter(Boolean).join(' · ');
  return (
    <RelatedRow targetType="person" id={person.id}>
      <span
        className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${avatarColor(person.id)}`}
        aria-hidden="true"
      >
        {personName(person).slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{personName(person)}</span>
        <span className="block truncate text-xs text-muted-foreground">{meta || '—'}</span>
      </span>
    </RelatedRow>
  );
}

function OpportunityRow({ opportunity }: { opportunity: Opportunity }) {
  return (
    <RelatedRow targetType="opportunity" id={opportunity.id}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{opportunity.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          预计成交 {formatDate(opportunity.expectedCloseDate)}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {opportunity.stage && <StageChip stage={opportunity.stage} />}
        <span className="text-sm font-semibold tabular-nums">{formatAmount(opportunity.amount)}</span>
      </span>
    </RelatedRow>
  );
}

function CompanyRow({ company }: { company: Company }) {
  const meta = [company.industry, company.domain].filter(Boolean).join(' · ');
  return (
    <RelatedRow targetType="company" id={company.id}>
      <span
        className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${avatarColor(company.id)}`}
        aria-hidden="true"
      >
        {company.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{company.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{meta || '—'}</span>
      </span>
    </RelatedRow>
  );
}

function OpportunityList({ opportunities }: { opportunities: Opportunity[] }) {
  return (
    <div className="space-y-1.5">
      {opportunities.map((opportunity) => (
        <OpportunityRow key={opportunity.id} opportunity={opportunity} />
      ))}
      {opportunities.length === 0 && <p className="text-xs text-muted-foreground">还没有商机</p>}
    </div>
  );
}

/**
 * 记录 360 的关联区块：补全「公司 ↔ 联系人 ↔ 商机」的业务链条。
 * 数据直接来自详情接口（抽屉已取好），不另发请求；商机的关联在字段区以 chip 呈现。
 */
export function RecordRelated({
  detail,
  targetType,
}: {
  detail: AnyRecord | undefined;
  targetType: TargetType;
}) {
  if (!detail) return null;

  if (targetType === 'company') {
    const company = detail as CompanyDetail;
    const people = company.people ?? [];
    return (
      <>
        <section className="space-y-2">
          <SectionHeader label="联系人" count={people.length} />
          <div className="space-y-1.5">
            {people.map((person) => (
              <PersonRow key={person.id} person={person} />
            ))}
            {people.length === 0 && <p className="text-xs text-muted-foreground">还没有联系人</p>}
          </div>
        </section>
        <section className="space-y-2">
          <SectionHeader label="商机" count={(company.opportunities ?? []).length} />
          <OpportunityList opportunities={company.opportunities ?? []} />
        </section>
      </>
    );
  }

  if (targetType === 'person') {
    const person = detail as PersonDetail;
    return (
      <>
        <section className="space-y-2">
          <SectionHeader label="所属公司" />
          <div className="space-y-1.5">
            {person.company ? (
              <CompanyRow company={person.company} />
            ) : (
              <p className="text-xs text-muted-foreground">未关联公司，编辑联系人可补全</p>
            )}
          </div>
        </section>
        <section className="space-y-2">
          <SectionHeader label="关联商机" count={(person.opportunities ?? []).length} />
          <OpportunityList opportunities={person.opportunities ?? []} />
        </section>
      </>
    );
  }

  return null;
}
