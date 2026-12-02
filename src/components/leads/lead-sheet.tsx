'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState } from '@/components/common/error-state';
import { RecordLinkChip } from '@/components/records/record-links';
import { RecordSection } from '@/components/records/record-section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api, jsonBody } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { LEAD_STATUSES } from '@/server/domain/lead';
import { LeadConvertDialog } from './lead-convert-dialog';
import { LeadDispositionDialog } from './lead-disposition-dialog';
import type { LeadDetail } from './lead-record';
import { LeadTransferDialog } from './lead-transfer-dialog';

export function LeadSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [dialog, setDialog] = useState<'transfer' | 'convert' | 'nurture' | 'discard' | null>(null);
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.leads.detail(id),
    queryFn: ({ signal }) => api<LeadDetail>(`/leads/${encodeURIComponent(id)}`, { signal }),
    retry: false,
  });
  const lead = detail.data;
  const claim = useMutation({
    mutationFn: () => api(`/leads/${id}/claim`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.leads.all }),
  });
  const restore = useMutation({
    mutationFn: () => api(`/leads/${id}/disposition`, { method: 'PATCH', ...jsonBody({ action: 'restore' }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.leads.all }),
  });
  const fields = lead ? [
    { label: '来源渠道', value: lead.channel },
    { label: '来源记录号', value: lead.sourceReference },
    { label: '客户公司', value: lead.companyName ?? '—' },
    { label: '线索联系人', value: lead.contactName ?? '—' },
    { label: '负责人', value: lead.owner?.name ?? lead.owner?.email ?? '—' },
    ...(lead.reviewOn ? [{ label: '复查日期', value: lead.reviewOn }] : []),
    ...(lead.discardReason ? [{ label: '淘汰原因', value: lead.discardReason }] : []),
    {
      label: '最近指派',
      value: lead.assignedAt
        ? [lead.assignedBy?.name ?? lead.assignedBy?.email, formatDateTime(lead.assignedAt)].filter(Boolean).join(' · ')
        : '—',
    },
  ] : [];
  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b pr-14">
          <SheetTitle className="wrap-anywhere">{lead?.title ?? '线索详情'}</SheetTitle>
          <SheetDescription>查看客户来源、负责人和转化结果</SheetDescription>
        </SheetHeader>
        {detail.isError ? (
          <ErrorState title="线索加载失败" message={detail.error.message} onRetry={() => void detail.refetch()} />
        ) : lead ? (
          <div className="space-y-5 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{LEAD_STATUSES[lead.status]}</Badge>
              {lead.canClaim && <Button size="sm" onClick={() => claim.mutate()} disabled={claim.isPending}>认领线索</Button>}
              {lead.canTransfer && <Button size="sm" variant="outline" onClick={() => setDialog('transfer')}>移交线索</Button>}
              {lead.canConvert && <Button size="sm" onClick={() => setDialog('convert')}>转化为商机</Button>}
              {lead.canChangeDisposition && (lead.discardReason ? (
                <Button size="sm" variant="outline" onClick={() => restore.mutate()} disabled={restore.isPending}>恢复线索</Button>
              ) : (
                <>
                  <Button size="sm" variant="outline" onClick={() => setDialog('nurture')}>安排复查</Button>
                  {lead.reviewOn && <Button size="sm" variant="outline" onClick={() => restore.mutate()} disabled={restore.isPending}>结束培育</Button>}
                  <Button size="sm" variant="outline" onClick={() => setDialog('discard')}>淘汰线索</Button>
                </>
              ))}
            </div>
            {claim.isError && <p role="alert" className="text-sm text-destructive">{claim.error.message}</p>}
            {restore.isError && <p role="alert" className="text-sm text-destructive">{restore.error.message}</p>}
            <dl className="grid grid-cols-2 gap-4">
              {fields.map(({ label, value }) => (
                <div key={label} className="min-w-0 space-y-1">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
            <RecordSection title="客户原话">
              <blockquote className="text-sm whitespace-pre-wrap wrap-anywhere">{lead.sourceExcerpt}</blockquote>
            </RecordSection>
            {lead.opportunity && (
              <RecordSection title="已转化的商机">
                <RecordLinkChip targetType="opportunity" id={lead.opportunity.id}>{lead.opportunity.name}</RecordLinkChip>
              </RecordSection>
            )}
          </div>
        ) : (
          <p role="status" className="p-4 text-sm text-muted-foreground">正在加载线索…</p>
        )}
        {lead && dialog === 'transfer' && <LeadTransferDialog lead={lead} onClose={() => setDialog(null)} />}
        {lead && dialog === 'convert' && <LeadConvertDialog lead={lead} onClose={() => setDialog(null)} />}
        {lead && (dialog === 'nurture' || dialog === 'discard') && (
          <LeadDispositionDialog id={id} kind={dialog} reviewOn={lead.reviewOn} onClose={() => setDialog(null)} />
        )}
      </SheetContent>
    </Sheet>
  );
}
