'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { LEAD_BATCH_HEADER, LEAD_BATCH_MAX_CHARS } from '@/server/domain/lead';

type ImportRow = { line: number; status: 'created' | 'kept' | 'error'; message: string | null };

const resultLabel = { created: '已新增', kept: '已有记录', error: '请修正' };

export function LeadImportDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const queryClient = useQueryClient();
  const submit = useMutation({
    mutationFn: () => api<{ rows: ImportRow[] }>('/leads/import', { method: 'POST', ...jsonBody({ text }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.leads.all }),
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submit.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>批量导入线索</DialogTitle>
          <DialogDescription>从表格粘贴制表符分隔的内容，每行一条，单次最多 50 条。最后两列可空，单元格内请使用单行文字。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); submit.mutate(); }}>
          <p className="text-sm text-muted-foreground break-words">{LEAD_BATCH_HEADER.join(' · ')}</p>
          <EntityFormField label="表格内容" required>
            {(attrs) => <Textarea {...attrs} value={text} maxLength={LEAD_BATCH_MAX_CHARS}
              disabled={submit.isPending} onChange={(event) => setText(event.target.value)} />}
          </EntityFormField>
          {submit.isError && <p role="alert" className="text-sm text-destructive">{submit.error.message}</p>}
          {submit.data && (
            <section aria-label="导入结果" aria-live="polite" className="space-y-2">
              <p className="text-sm font-medium">处理了 {submit.data.rows.length} 行</p>
              <ul className="max-h-52 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
                {submit.data.rows.map(({ line, status, message }) => (
                  <li key={line}>第 {line} 行 · {resultLabel[status]}{message ? ` · ${message}` : ''}</li>
                ))}
              </ul>
            </section>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={submit.isPending}>关闭</Button>
            <Button type="submit" disabled={submit.isPending || !text.trim()}>
              {submit.isPending ? '正在导入…' : '导入线索'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
