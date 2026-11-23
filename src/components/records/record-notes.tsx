'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/empty-state';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api, buildQuery } from '@/lib/api-client';
import { formatRelative } from '@/lib/format';
import { invalidateRecord, queryKeys } from '@/lib/query-keys';
import type { Note, TargetType } from '@/lib/types';
import { RecordSection } from './record-section';

export function RecordNotes({ targetType, targetId }: { targetType: TargetType; targetId: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');

  const notesQuery = useQuery({
    queryKey: queryKeys.record.notes(targetType, targetId),
    queryFn: () => api<Note[]>(`/notes${buildQuery({ targetType, targetId })}`),
  });

  const addNoteMutation = useMutation({
    mutationFn: (body: string) =>
      api('/notes', { method: 'POST', body: JSON.stringify({ targetType, targetId, body }) }),
    onSuccess: () => {
      setDraft('');
      invalidateRecord(queryClient, targetType, targetId);
    },
    onError: (error) => toast.error(error.message),
  });

  function submit() {
    if (draft.trim()) addNoteMutation.mutate(draft.trim());
  }

  return (
    <RecordSection title="备注" count={notesQuery.data?.length}>
      <div className="space-y-2">
        {notesQuery.data?.map((note) => (
          <div key={note.id} className="rounded-lg border bg-muted/40 p-2.5">
            <p className="whitespace-pre-wrap text-sm">{note.body}</p>
            <p className="mt-1 text-xs text-muted-foreground-weak">{formatRelative(note.createdAt)}</p>
          </div>
        ))}
        {notesQuery.data?.length === 0 ? (
          <EmptyState
            size="compact"
            icon={StickyNote}
            title="暂无备注"
            hint="记录沟通要点，团队随时可查。"
            className="rounded-lg border border-dashed border-border/70"
          />
        ) : null}
        {notesQuery.isError && (
          <p className="text-xs text-destructive">备注加载失败：{notesQuery.error.message}</p>
        )}
      </div>
      <div className="mt-2 space-y-2">
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="添加备注…（Ctrl+Enter 提交）"
          rows={2}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') submit();
          }}
        />
        <Button size="sm" disabled={!draft.trim() || addNoteMutation.isPending} onClick={submit}>
          {addNoteMutation.isPending && <Loader2 className="size-3 animate-spin" />}
          添加备注
        </Button>
      </div>
    </RecordSection>
  );
}
