'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export function LeadDispositionDialog({ id, kind, reviewOn, onClose }: {
  id: string;
  kind: 'nurture' | 'discard';
  reviewOn: string | null;
  onClose: () => void;
}) {
  const [value, setValue] = useState(kind === 'nurture' ? reviewOn ?? '' : '');
  const queryClient = useQueryClient();
  const mutate = useMutation({
    mutationFn: () => api(`/leads/${id}/disposition`, {
      method: 'PATCH', ...jsonBody(kind === 'nurture' ? { action: kind, reviewOn: value } : { action: kind, reason: value }),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.leads.all });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !mutate.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === 'nurture' ? '安排复查' : '淘汰线索'}</DialogTitle>
          <DialogDescription>{kind === 'nurture' ? '选择下一次联系客户的日期。' : '记录停止跟进的原因，日后可恢复。'}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); mutate.mutate(); }}>
          {kind === 'nurture' ? (
            <EntityFormField label="复查日期" required>
              {(attrs) => <Input {...attrs} type="date" max="9999-12-31" value={value} onChange={(event) => setValue(event.target.value)} />}
            </EntityFormField>
          ) : (
            <EntityFormField label="淘汰原因" required>
              {(attrs) => <Textarea {...attrs} maxLength={1000} value={value} onChange={(event) => setValue(event.target.value)} />}
            </EntityFormField>
          )}
          {mutate.isError && <p role="alert" className="text-sm text-destructive">{mutate.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={mutate.isPending} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={mutate.isPending || !value.trim()}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
