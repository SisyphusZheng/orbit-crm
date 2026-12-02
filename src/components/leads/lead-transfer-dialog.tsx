'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { LeadDetail } from './lead-record';

export function LeadTransferDialog({ lead, onClose }: { lead: LeadDetail; onClose: () => void }) {
  const [ownerId, setOwnerId] = useState('');
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: queryKeys.workspaceMembers,
    queryFn: ({ signal }) => api<{ id: string; name: string }[]>('/workspaces/members', { signal }),
  });
  const transfer = useMutation({
    mutationFn: () => api(`/leads/${lead.id}/transfer`, { method: 'POST', ...jsonBody({ ownerId }) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.leads.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.record.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.all }),
      ]);
      toast.success('线索负责人已更新');
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !transfer.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>移交线索</DialogTitle>
          <DialogDescription>转化后的商机也会分配给同一位工作区成员。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); transfer.mutate(); }}>
          <EntityFormField label="新负责人" required>
            {(attrs) => (
              <select
                {...attrs}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                disabled={members.isPending || transfer.isPending}
                value={ownerId}
                onChange={(event) => setOwnerId(event.target.value)}
              >
                <option value="">{members.isPending ? '正在加载成员…' : '请选择工作区成员'}</option>
                {members.data?.filter(({ id }) => id !== lead.ownerId).map(({ id, name }) =>
                  <option key={id} value={id}>{name}</option>,
                )}
              </select>
            )}
          </EntityFormField>
          {members.isError && <p role="alert" className="text-sm text-destructive">{members.error.message}</p>}
          {transfer.isError && <p role="alert" className="text-sm text-destructive">{transfer.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={transfer.isPending} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={!ownerId || transfer.isPending}>{transfer.isPending ? '正在移交…' : '确认移交'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
