'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { leadCreateSchema, type LeadCreateInput } from '@/server/domain/lead';

export function LeadCreateDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<LeadCreateInput>({
    resolver: zodResolver(leadCreateSchema),
    defaultValues: { title: '', channel: '', sourceReference: '', sourceExcerpt: '', companyName: '', contactName: '' },
  });
  const { errors } = form.formState;
  const create = useMutation({
    mutationFn: (value: LeadCreateInput) =>
      api<{ id: string; created: boolean; sourceChanged: boolean }>('/leads', { method: 'POST', ...jsonBody(value) }),
    onSuccess: async ({ id, created, sourceChanged }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.leads.all });
      if (sourceChanged) {
        toast.warning('该来源已登记，保留原先的客户原话。');
      } else {
        toast.success(created ? '线索已登记' : '该来源已登记，已打开对应线索');
      }
      onSaved(id);
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>登记线索</DialogTitle>
          <DialogDescription>同一渠道的同一来源记录号会打开已有线索。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={form.handleSubmit((value) => create.mutate(value))}>
          <fieldset disabled={create.isPending} className="grid min-w-0 gap-4 sm:grid-cols-2">
            <EntityFormField label="线索名称" required className="sm:col-span-2" error={errors.title?.message}>
              {(attrs) => <Input {...attrs} maxLength={160} {...form.register('title')} />}
            </EntityFormField>
            <EntityFormField label="来源渠道" required error={errors.channel?.message}>
              {(attrs) => <Input {...attrs} maxLength={80} placeholder="例如展会、邮件" {...form.register('channel')} />}
            </EntityFormField>
            <EntityFormField label="来源记录号" required error={errors.sourceReference?.message}>
              {(attrs) => <Input {...attrs} maxLength={160} placeholder="例如展会名单行号" {...form.register('sourceReference')} />}
            </EntityFormField>
            <EntityFormField label="客户公司名称" error={errors.companyName?.message}>
              {(attrs) => <Input {...attrs} maxLength={120} {...form.register('companyName')} />}
            </EntityFormField>
            <EntityFormField label="联系人名称" error={errors.contactName?.message}>
              {(attrs) => <Input {...attrs} maxLength={120} {...form.register('contactName')} />}
            </EntityFormField>
            <EntityFormField label="客户原话" required className="sm:col-span-2" error={errors.sourceExcerpt?.message}>
              {(attrs) => <Textarea {...attrs} maxLength={5000} {...form.register('sourceExcerpt')} />}
            </EntityFormField>
          </fieldset>
          {create.isError && <p role="alert" className="text-sm text-destructive">{create.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={create.isPending} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? '正在登记…' : '登记线索'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
