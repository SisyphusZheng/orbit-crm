'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { formatContractFee, type ContractDetail } from './contract-record';

export function ContractApprovalDialog({ detail, onClose }: { detail: ContractDetail; onClose: () => void }) {
  const client = useQueryClient();
  const approve = useMutation({
    mutationFn: (evidence: string) => api(`/contracts/${detail.id}/approve-terms`, {
      method: 'POST', ...jsonBody({ revision: detail.revision, evidence }),
    }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.contracts.all });
      toast.success('已批准当前条款');
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !approve.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>批准商业条款</DialogTitle>
          <DialogDescription>
            第 {detail.revision} 版 · {formatContractFee(detail.annualFee)}／年 · {detail.startsOn ?? '—'} 至 {detail.endsOn ?? '—'}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm whitespace-pre-wrap wrap-anywhere">{detail.scope ?? '—'}</p>
        <form className="space-y-4" method="post" onSubmit={(event) => {
          event.preventDefault();
          approve.mutate(String(new FormData(event.currentTarget).get('evidence') ?? '').trim());
        }}>
          <EntityFormField label="批准依据" required>
            {(props) => <Textarea {...props} name="evidence" maxLength={1000} />}
          </EntityFormField>
          {approve.isError && <p role="alert" className="text-sm text-destructive">{approve.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={approve.isPending}>取消</Button>
            <Button type="submit" disabled={approve.isPending}>确认批准</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
