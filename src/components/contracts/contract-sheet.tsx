'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/common/error-state';
import { RecordLinkChip } from '@/components/records/record-links';
import { RecordSection } from '@/components/records/record-section';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { ContractApprovalDialog } from './contract-approval-dialog';
import { ContractDraftDialog } from './contract-draft-dialog';
import { ContractStatusBadge, formatContractFee, type ContractDetail } from './contract-record';
import { ContractSignDialog } from './contract-sign-dialog';

export function ContractSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [dialog, setDialog] = useState<'edit' | 'sign' | 'approve' | null>(null);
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
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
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
              {detail.status === 'draft' && !detail.saleDeclined && (
                <Button size="sm" variant="outline" onClick={() => setDialog('edit')}>编辑合同</Button>
              )}
              {detail.canApproveTerms && !detail.approval.current && (
                <Button size="sm" variant="outline" onClick={() => setDialog('approve')}>批准商业条款</Button>
              )}
              {detail.canSign && <Button size="sm" onClick={() => setDialog('sign')}>登记签署</Button>}
              {detail.signedOn && <Button size="sm" variant="outline" asChild><Link href={`/contracts/${detail.id}/lifecycle`}>客户履约</Link></Button>}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-4">
              {fields.map(({ label, value }) => (
                <div key={label} className="min-w-0 space-y-1">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
            {(detail.status === 'draft' || detail.approval.current) && (
              <RecordSection title="商业条款审批">
                <p className="text-sm">
                  {detail.approval.current
                    ? `第 ${detail.approval.current.revision} 版已由 ${detail.approval.current.approvedBy.name} 批准`
                    : detail.saleDeclined ? '此续约已关闭'
                      : detail.approval.required ? `第 ${detail.revision} 版待批准` : '当前条款可登记签署'}
                </p>
                {detail.approval.previous && <p className="text-xs text-muted-foreground">第 {detail.approval.previous.revision} 版已有批准记录。</p>}
                {detail.approval.current && (
                  <>
                    {detail.approval.current.basis?.amount && (
                      <p className="text-xs text-muted-foreground">
                        {detail.approval.current.basis.kind === 'original_annual_fee' ? '审批时的原合同年费' : '审批时的商机预计金额'}
                        {' · '}{formatContractFee(detail.approval.current.basis.amount)}
                      </p>
                    )}
                    <p className="text-sm whitespace-pre-wrap wrap-anywhere">{detail.approval.current.evidence}</p>
                  </>
                )}
              </RecordSection>
            )}
            {detail.originalContractId && (
              <Link className="text-sm font-medium text-primary hover:underline" href={`/contracts/${detail.originalContractId}/lifecycle`}>查看原合同履约</Link>
            )}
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
        {detail && dialog === 'approve' && <ContractApprovalDialog detail={detail} onClose={() => setDialog(null)} />}
        {detail && dialog === 'sign' && <ContractSignDialog detail={detail} onClose={() => setDialog(null)} />}
      </SheetContent>
    </Sheet>
  );
}
