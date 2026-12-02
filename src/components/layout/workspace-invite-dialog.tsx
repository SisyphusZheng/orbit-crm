'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, jsonBody } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { invitationCreateSchema, type InvitationCreateInput } from '@/server/domain/workspace-invitation';

export function WorkspaceInviteDialog({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const form = useForm<InvitationCreateInput>({ resolver: zodResolver(invitationCreateSchema), defaultValues: { email: '' } });
  const create = useMutation({
    mutationFn: async (value: InvitationCreateInput) => {
      const data = await api<{ token: string; expiresAt: string }>('/workspace-invitations', { method: 'POST', ...jsonBody(value) });
      const link = new URL('/join', window.location.href);
      link.hash = new URLSearchParams({ token: data.token }).toString();
      return { link: link.href, expiresAt: data.expiresAt };
    },
  });
  const invite = create.data;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>邀请成员</DialogTitle>
          <DialogDescription>生成邀请链接后，将链接发给使用该邮箱的成员。</DialogDescription>
        </DialogHeader>
        {invite ? (
          <div className="space-y-4">
            <EntityFormField label="邀请链接">
              {(attrs) => <Input {...attrs} value={invite.link} readOnly onFocus={(event) => event.target.select()} />}
            </EntityFormField>
            <p className="text-sm text-muted-foreground">有效至 {formatDateTime(invite.expiresAt)}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>完成</Button>
              <Button type="button" onClick={async () => {
                if (navigator.clipboard) {
                  await navigator.clipboard.writeText(invite.link).then(() => setCopied(true), () => setCopied(false));
                }
              }}>{copied ? '已复制' : '复制链接'}</Button>
            </div>
          </div>
        ) : (
          <form className="space-y-4" noValidate onSubmit={form.handleSubmit((value) => create.mutate(value))}>
            <EntityFormField label="受邀邮箱" required error={form.formState.errors.email?.message}>
              {(attrs) => <Input {...attrs} type="email" autoComplete="off" disabled={create.isPending} {...form.register('email')} />}
            </EntityFormField>
            {create.isError && <p role="alert" className="text-sm text-destructive">{create.error.message}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={create.isPending} onClick={onClose}>取消</Button>
              <Button type="submit" disabled={create.isPending}>{create.isPending ? '正在生成…' : '生成邀请链接'}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
