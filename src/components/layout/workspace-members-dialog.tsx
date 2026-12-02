'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { WorkspaceRole } from '@/server/domain/workspace-constants';
import { memberOffboardSchema, type MemberOffboardInput } from '@/server/domain/workspace-offboarding';

const selectClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm';

export function WorkspaceMembersDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const form = useForm<MemberOffboardInput>({
    resolver: zodResolver(memberOffboardSchema),
    defaultValues: { departingId: '', replacementId: '' },
  });
  const departingId = useWatch({ control: form.control, name: 'departingId' });
  const members = useQuery({
    queryKey: queryKeys.workspaceMembers,
    queryFn: ({ signal }) => api<{ id: string; name: string; role: WorkspaceRole }[]>('/workspaces/members', { signal }),
  });
  const { errors } = form.formState;
  const offboard = useMutation({
    mutationFn: (value: MemberOffboardInput) =>
      api<{ movedLeads: number; movedOpportunities: number }>('/workspaces/members/offboard', {
        method: 'POST', ...jsonBody(value),
      }),
    onSuccess: async ({ movedLeads, movedOpportunities }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workspaceMembers }),
        queryClient.invalidateQueries({ queryKey: queryKeys.leads.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.record.all }),
      ]);
      toast.success(`已移交 ${movedLeads} 条线索、${movedOpportunities} 笔商机，成员访问已停用`);
      onClose();
    },
  });
  const options = members.data ?? [];

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !offboard.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>移交并停用成员</DialogTitle>
          <DialogDescription>将未完成的线索和进行中的商机移交给接手人。已完成事项保留历史负责人和署名。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={form.handleSubmit((value) => offboard.mutate(value))}>
          <EntityFormField label="离开的成员" required error={errors.departingId?.message}>
            {(attrs) => (
              <select {...attrs} className={selectClass} disabled={members.isPending || offboard.isPending}
                {...form.register('departingId', { onChange: () => form.setValue('replacementId', '') })}>
                <option value="">请选择普通成员</option>
                {options.filter(({ role }) => role === 'member').map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            )}
          </EntityFormField>
          <EntityFormField label="接手成员" required error={errors.replacementId?.message}>
            {(attrs) => (
              <select {...attrs} className={selectClass} disabled={!departingId || offboard.isPending}
                {...form.register('replacementId')}>
                <option value="">请选择接手成员</option>
                {options.filter(({ id }) => id !== departingId).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            )}
          </EntityFormField>
          {members.isError && <p role="alert" className="text-sm text-destructive">{members.error.message}</p>}
          {offboard.isError && <p role="alert" className="text-sm text-destructive">{offboard.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={offboard.isPending} onClick={onClose}>取消</Button>
            <Button type="submit" variant="destructive" disabled={offboard.isPending || !departingId}>
              {offboard.isPending ? '正在移交…' : '确认移交并停用'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
