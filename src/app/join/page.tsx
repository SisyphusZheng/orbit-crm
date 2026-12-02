'use client';

import { useMutation } from '@tanstack/react-query';
import { useState, useSyncExternalStore } from 'react';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, ApiError, jsonBody } from '@/lib/api-client';
import { switchWorkspaceDocument } from '@/lib/workspace-selection';
import { invitationAcceptSchema } from '@/server/domain/workspace-invitation';

function readFragment() {
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
}

function subscribeToFragment(change: () => void) {
  window.addEventListener('hashchange', change);
  return () => window.removeEventListener('hashchange', change);
}

const emptyFragment = () => '';

export default function JoinPage() {
  const fragment = useSyncExternalStore(subscribeToFragment, readFragment, emptyFragment);
  const [input, setInput] = useState<string>();
  const [error, setError] = useState<string | undefined>();
  const token = input ?? fragment;
  const accept = useMutation({
    mutationFn: (value: string) => api<{ workspaceId: string; profileId: string }>(
      '/workspace-invitations/accept', { method: 'POST', ...jsonBody({ token: value }) },
    ),
    onSuccess: ({ workspaceId, profileId }) => switchWorkspaceDocument(profileId, workspaceId, '/dashboard'),
  });
  const signInUrl = `/login?next=/join#${new URLSearchParams({ token })}`;

  return (
    <main className="auth-page">
      <Card className="auth-card w-full max-w-md">
        <CardHeader>
          <h1 className="text-xl font-semibold">加入 Orbit CRM 工作区</h1>
          <CardDescription>登录受邀邮箱的账号后，即可接受邀请。</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            const value = invitationAcceptSchema.safeParse({ token });
            if (!value.success) {
              setError(value.error.issues[0]?.message);
              return;
            }
            setError(undefined);
            accept.mutate(value.data.token);
          }}>
            {!fragment && (
              <EntityFormField label="邀请凭据" error={error}>
                {(attrs) => <Input {...attrs} value={token} onChange={(event) => setInput(event.target.value)} />}
              </EntityFormField>
            )}
            {fragment && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {accept.isError && <p role="alert" className="text-sm text-destructive">{accept.error.message}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={accept.isPending}>{accept.isPending ? '正在加入…' : '接受邀请'}</Button>
              {accept.error instanceof ApiError && (accept.error.status === 401 || accept.error.status === 403) && (
                <Button asChild variant="outline"><a href={signInUrl}>登录受邀账号</a></Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
