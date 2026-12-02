'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { contractSignSchema, type ContractSignInput } from '@/server/domain/contract';
import type { ContractDetail } from './contract-record';

export function ContractSignDialog({ detail, onClose }: { detail: ContractDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { today } = detail;
  const form = useForm<ContractSignInput>({
    resolver: zodResolver(contractSignSchema),
    defaultValues: { revision: detail.revision, signedOn: today, signingEvidence: '' },
  });
  const sign = useMutation({
    mutationFn: (value: ContractSignInput) =>
      api(`/contracts/${detail.id}/sign`, { method: 'POST', ...jsonBody(value) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.contracts.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ]);
      toast.success('已登记签署');
      onClose();
    },
  });
  const { errors } = form.formState;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !sign.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>登记签署</DialogTitle>
          <DialogDescription>保存签署日期及凭据后，合同编号、关联记录和条款将锁定。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={form.handleSubmit((value) => sign.mutate(value))}>
          <fieldset disabled={sign.isPending} className="min-w-0 space-y-4">
            <EntityFormField label="签署日期" required error={errors.signedOn?.message}>
              {(attrs) => <Input {...attrs} type="date" max={today} {...form.register('signedOn')} />}
            </EntityFormField>
            <EntityFormField label="签署凭据" required error={errors.signingEvidence?.message}>
              {(attrs) => <Textarea {...attrs} maxLength={1000} placeholder="例如电子签文件编号或归档位置" {...form.register('signingEvidence')} />}
            </EntityFormField>
          </fieldset>
          {sign.isError && <p role="alert" className="text-sm text-destructive">{sign.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={sign.isPending}>取消</Button>
            <Button type="submit" disabled={sign.isPending}>{sign.isPending ? '正在登记…' : '确认签署'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
