'use client';

import { Building2, ChevronRight, Target, Users } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { StageChip } from '@/components/records/stage-chip';
import { avatarColor, formatAmount, formatDate } from '@/lib/format';
import { personName, type Company, type Opportunity, type Person, type TargetType } from '@/lib/types';
import { useRecordNavigate } from './record-links';
import { RecordSection } from './record-section';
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
  if (opportunities.length === 0) {
    return (
      <EmptyState
        size="compact"
        icon={Target}
        title="暂无商机"
        hint="新建商机并关联到该记录后，会显示在这里。"
        className="rounded-lg border border-dashed border-border/70"
      />
    );
  }
  return (
    <div className="space-y-1.5">
      {opportunities.map((opportunity) => (
        <OpportunityRow key={opportunity.id} opportunity={opportunity} />
      ))}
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
        <RecordSection title="联系人" count={people.length}>
          {people.length > 0 ? (
            <div className="space-y-1.5">
              {people.map((person) => (
                <PersonRow key={person.id} person={person} />
              ))}
            </div>
          ) : (
            <EmptyState
              size="compact"
              icon={Users}
              title="暂无联系人"
              hint="通过新建联系人并关联到该公司，即可在这里看到。"
              className="rounded-lg border border-dashed border-border/70"
            />
          )}
        </RecordSection>
        <RecordSection title="商机" count={(company.opportunities ?? []).length}>
          <OpportunityList opportunities={company.opportunities ?? []} />
        </RecordSection>
      </>
    );
  }

  if (targetType === 'person') {
    const person = detail as PersonDetail;
    return (
      <>
        <RecordSection title="所属公司">
          {person.company ? (
            <div className="space-y-1.5">
              <CompanyRow company={person.company} />
            </div>
          ) : (
            <EmptyState
              size="compact"
              icon={Building2}
              title="暂无关联公司"
              hint="编辑联系人可补全所属公司。"
              className="rounded-lg border border-dashed border-border/70"
            />
          )}
        </RecordSection>
        <RecordSection title="关联商机" count={(person.opportunities ?? []).length}>
          <OpportunityList opportunities={person.opportunities ?? []} />
        </RecordSection>
      </>
    );
  }

  return null;
}
