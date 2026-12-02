'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState } from '@/components/common/error-state';
import { DetailSheet } from '@/components/common/detail-sheet';
import { RecordLinkChip } from '@/components/records/record-links';
import { RecordSection } from '@/components/records/record-section';
import { Button } from '@/components/ui/button';
import { SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { ContractDraftDialog } from './contract-draft-dialog';
import { ContractStatusBadge, formatContractFee, type ContractDetail } from './contract-record';
import { ContractSignDialog } from './contract-sign-dialog';

export function ContractSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [dialog, setDialog] = useState<'edit' | 'sign' | null>(null);
  const detailQuery = useQuery({
    queryKey: queryKeys.contracts.detail(id),
    queryFn: ({ signal }) => api<ContractDetail>(`/contracts/${encodeURIComponent(id)}`, { signal }),
    retry: false,
  });
  const detail = detailQuery.data;

  const fields = detail ? [
    { label: '客户公司', value: <RecordLinkChip targetType="company" id={detail.company.id}>{detail.company.name}</RecordLinkChip> },
    {
      label: '关联商机',
      value: detail.opportunity
        ? <RecordLinkChip targetType="opportunity" id={detail.opportunity.id}>{detail.opportunity.name}</RecordLinkChip>
        : '—',
    },
    { label: '合同年费（人民币元／年）', value: formatContractFee(detail.annualFee) },
    { label: '生效日期', value: formatDate(detail.startsOn) },
    { label: '到期日期', value: formatDate(detail.endsOn) },
    { label: '签署日期', value: formatDate(detail.signedOn) },
  ] : [];

  return (
    <DetailSheet open onClose={onClose}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b pr-14">
          <SheetTitle className="wrap-anywhere">{detail?.name ?? '合同详情'}</SheetTitle>
          <SheetDescription className="wrap-anywhere">{detail?.number ?? '查看合同条款和签署记录'}</SheetDescription>
        </SheetHeader>

        {detailQuery.isError ? (
          <ErrorState
            title="合同详情加载失败"
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detail ? (
          <div className="space-y-5 px-4 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <ContractStatusBadge status={detail.status} />
              {detail.status === 'draft' && (
                <Button size="sm" variant="outline" onClick={() => setDialog('edit')}>编辑合同</Button>
              )}
              {detail.canSign && <Button size="sm" onClick={() => setDialog('sign')}>登记签署</Button>}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-4">
              {fields.map(({ label, value }) => (
                <div key={label} className="min-w-0 space-y-1">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
            <RecordSection title="合同范围">
              <p className="text-sm whitespace-pre-wrap wrap-anywhere">{detail.scope ?? '—'}</p>
            </RecordSection>
            <RecordSection title="签署凭据">
              <p className="text-sm whitespace-pre-wrap wrap-anywhere">{detail.signingEvidence ?? '—'}</p>
            </RecordSection>
          </div>
        ) : (
          <p role="status" className="p-4 text-sm text-muted-foreground">正在加载合同…</p>
        )}

        {detail && dialog === 'edit' && (
          <ContractDraftDialog detail={detail} onClose={() => setDialog(null)} onSaved={() => setDialog(null)} />
        )}
        {detail && dialog === 'sign' && <ContractSignDialog detail={detail} onClose={() => setDialog(null)} />}
      </SheetContent>
    </DetailSheet>
  );
}
