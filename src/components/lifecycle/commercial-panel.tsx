'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/common/error-state';
import { formatContractFee } from '@/components/contracts/contract-record';
import { RecordLinkChip } from '@/components/records/record-links';
import { api, buildQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import type { ContractSale } from '@/server/services/contract-sales-store';
import type { getAccountCommercial, getContractCommercial } from '@/server/services/lifecycle-sales.service';
import { ActionForm, DateField, TextField, fieldText, lifecyclePath } from './action-form';
import { LifecycleSection, Readouts } from './delivery-panel';

export type AccountCommercial = Awaited<ReturnType<typeof getAccountCommercial>>;
type ContractCommercial = Awaited<ReturnType<typeof getContractCommercial>>;

export function CommercialAmounts({ detail, asOf, onChange }: {
  detail: AccountCommercial;
  asOf: string;
  onChange: (date: string) => void;
}) {
  return (
    <div className="space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        已生效年费及累计周期结果的统计日
        <input type="date" value={asOf || detail.asOf} onChange={(event) => { if (event.target.value) onChange(event.target.value); }}
          className="rounded-md border border-input bg-background px-2 py-1" />
      </label>
      <Readouts items={[
        ['已生效年费（人民币／年）', formatContractFee(detail.effectiveAnnualFee)],
        ['当前在谈扩容预计新增年费', formatContractFee(detail.expansionForecast)],
        ['累计续约缩减年费', formatContractFee(detail.renewalReduction)],
        ['累计到期流失年费', formatContractFee(detail.churnAnnualFee)],
      ]} />
    </div>
  );
}

export function SaleSummary({ sale, asOf }: { sale: ContractSale; asOf: string }) {
  const status = sale.declinedOn ? '已确认不续约'
    : sale.successorSignedOn ? (sale.successorStartsOn && asOf < sale.successorStartsOn ? '已签约 · 待生效' : '已签约')
      : '在谈';
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{sale.kind === 'renewal' ? '原合同续约' : `${sale.site}独立扩容`} · {status}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <RecordLinkChip id={sale.opportunityId} targetType="opportunity">{sale.opportunityName}</RecordLinkChip>
        <Link href={`/contracts/${sale.originalContractId}/lifecycle`} className="text-sm font-medium text-primary hover:underline">原合同履约</Link>
        {sale.successorContractId && (
          <Link href={`/contracts?record=${sale.successorContractId}`} className="text-sm font-medium text-primary hover:underline">
            {sale.successorSignedOn ? '查看已签合同' : '打开合同草稿'}
          </Link>
        )}
      </div>
      <Readouts items={[
        ['原合同', sale.originalName],
        ['原周期到期', formatDate(sale.cycleEndsOn)],
        ['原合同年费', formatContractFee(sale.originalAnnualFee)],
        ['商机预计金额', formatContractFee(sale.amount)],
        ['合同范围', sale.scope],
        ['商机经办人', sale.createdBy.name],
        ...(sale.successorSignedOn ? [
          ['已签年费', formatContractFee(sale.successorAnnualFee)] as [string, string],
          ['生效与到期', `${formatDate(sale.successorStartsOn)} 至 ${formatDate(sale.successorEndsOn)}`] as [string, string],
        ] : []),
        ...(sale.declinedOn ? [
          ['客户不续约确认', `${formatDate(sale.declinedOn)} · ${sale.declinedBy?.name ?? ''}`] as [string, string],
          ['不续约凭据', sale.declineEvidence] as [string, string | null],
        ] : []),
      ]} />
    </div>
  );
}

function CreateSalesDraft({
  id, endpoint, sale, startsOn,
}: { id: string; endpoint: string; sale: ContractSale; startsOn: string | null }) {
  return (
    <details className="space-y-3">
      <summary className="cursor-pointer text-sm font-medium">起草{sale.kind === 'renewal' ? '续约' : '扩容'}合同</summary>
      <ActionForm id={id} endpoint={endpoint} submitLabel="创建合同草稿" success="已创建合同草稿" input={(fields) => ({
        action: 'draft_sale', saleId: sale.id, number: fieldText(fields, 'number'), name: fieldText(fields, 'name'),
        annualFee: fieldText(fields, 'annualFee'), startsOn: fieldText(fields, 'startsOn'), endsOn: fieldText(fields, 'endsOn'),
        scope: fieldText(fields, 'scope'),
      })}>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="合同编号" name="number" maxLength={80} />
          <TextField label="合同名称" name="name" maxLength={160} initial={sale.opportunityName.slice(0, 160)} />
          <TextField label="合同年费（人民币元）" name="annualFee" maxLength={13} decimal initial={sale.amount} />
          <DateField label="合同生效日" name="startsOn" initial={startsOn} min={startsOn ?? undefined} max={startsOn ?? undefined} />
          <DateField label="合同到期日" name="endsOn" min={startsOn ?? undefined} />
        </div>
        <TextField label="合同范围" name="scope" maxLength={2000} multiline initial={sale.scope} />
      </ActionForm>
    </details>
  );
}

export function CommercialPanel({ id }: { id: string }) {
  const [asOf, setAsOf] = useState('');
  const endpoint = `${lifecyclePath(id)}/sales`;
  const query = useQuery({
    queryKey: queryKeys.contracts.commercial(id, asOf),
    queryFn: ({ signal }) => api<ContractCommercial>(`${endpoint}${buildQuery({ asOf })}`, { signal }),
  });
  return (
    <LifecycleSection title="续约与扩容">
      {query.isPending ? <p role="status" className="text-sm text-muted-foreground">正在加载续约与扩容…</p>
        : query.isError ? <ErrorState title="续约与扩容加载失败" message={query.error.message} onRetry={() => void query.refetch()} />
          : (
            <>
              <CommercialAmounts detail={query.data} asOf={asOf} onChange={setAsOf} />
              <Link className="text-sm font-medium text-primary hover:underline" href={`/companies/${query.data.company.id}/commercial`}>查看该客户所有续约与扩容</Link>
              {query.data.sales.map((sale) => (
                <div key={sale.id} className="space-y-4 border-t pt-4">
                  <SaleSummary sale={sale} asOf={query.data.asOf} />
                  {query.data.canManage && !sale.declinedOn && !sale.successorSignedOn && (
                    <>
                      {!sale.successorContractId && <CreateSalesDraft {...{ id, endpoint, sale }}
                        startsOn={sale.kind === 'renewal' ? query.data.renewalStartsOn : null} />}
                      {sale.kind === 'renewal' && (
                        <details className="space-y-3">
                          <summary className="cursor-pointer text-sm font-medium">客户不续约</summary>
                          <ActionForm id={id} endpoint={endpoint} submitLabel="确认不续约" success="已登记不续约" variant="outline"
                            input={(fields) => ({ action: 'decline_renewal', saleId: sale.id, on: fieldText(fields, 'on'), evidence: fieldText(fields, 'evidence') })}>
                            <DateField label="客户确认日期" initial={query.data.today} max={query.data.today} />
                            <TextField label="不续约凭据" name="evidence" maxLength={1000} multiline />
                          </ActionForm>
                        </details>
                      )}
                    </>
                  )}
                </div>
              ))}
              {query.data.canManage && (
                <div className="space-y-4 border-t pt-4">
                  {!query.data.sales.some((sale) => sale.kind === 'renewal') && (
                    query.data.canGenerateRenewal
                      ? <ActionForm id={id} endpoint={endpoint} submitLabel="生成续约商机" success="续约商机已生成"
                        input={() => ({ action: 'open_renewal' })} />
                      : <p className="text-sm text-muted-foreground">续约窗口从 {formatDate(query.data.renewalOpensOn)} 开始。</p>
                  )}
                  <details className="space-y-3">
                    <summary className="cursor-pointer text-sm font-medium">新增扩容商机</summary>
                    <ActionForm id={id} endpoint={endpoint} submitLabel="创建扩容商机" success="扩容商机已创建"
                      input={(fields) => ({
                        action: 'open_expansion', site: fieldText(fields, 'site'), scope: fieldText(fields, 'scope'),
                        amount: fieldText(fields, 'amount'), expectedCloseDate: fieldText(fields, 'expectedCloseDate'),
                      })}>
                      <TextField label="扩容厂区" name="site" maxLength={160} />
                      <TextField label="新增范围" name="scope" maxLength={2000} multiline />
                      <TextField label="预计新增年费（人民币元）" name="amount" maxLength={13} decimal />
                      <DateField label="预计成交日" name="expectedCloseDate" initial={query.data.today} />
                    </ActionForm>
                  </details>
                </div>
              )}
            </>
          )}
    </LifecycleSection>
  );
}
