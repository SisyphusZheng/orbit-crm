'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, jsonBody } from '@/lib/api-client';
import type { WorkspaceSummary } from '@/lib/workspace-selection';
import { workspaceCreateSchema } from '@/server/api/schemas';

type WorkspaceFields = z.infer<typeof workspaceCreateSchema>;

export function WorkspaceCreateDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (workspaceId: string) => void;
}) {
  const form = useForm<WorkspaceFields>({
    resolver: zodResolver(workspaceCreateSchema),
    defaultValues: { name: '' },
  });
  const create = useMutation({
    mutationFn: (value: WorkspaceFields) =>
      api<WorkspaceSummary>('/workspaces', { method: 'POST', ...jsonBody(value) }),
    onSuccess: ({ id }) => onCreated(id),
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建工作区</DialogTitle>
          <DialogDescription>创建一个只有默认商机阶段的空白工作区。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={form.handleSubmit((value) => create.mutate(value))}>
          <EntityFormField label="工作区名称" required error={form.formState.errors.name?.message}>
            {(attrs) => <Input {...attrs} {...form.register('name')} maxLength={80} disabled={create.isPending} />}
          </EntityFormField>
          {create.isError && <p role="alert" className="text-sm text-destructive">{create.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={create.isPending} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? '正在创建…' : '创建并进入'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
