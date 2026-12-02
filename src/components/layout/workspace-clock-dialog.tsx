'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, jsonBody } from '@/lib/api-client';
import { DEFAULT_WORKSPACE_TIME_ZONE } from '@/server/domain/workspace-clock';

const examples = [DEFAULT_WORKSPACE_TIME_ZONE, 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York', 'America/Los_Angeles'];

export function WorkspaceClockDialog({ initial, onClose }: { initial?: string; onClose: () => void }) {
  const [timeZone, setTimeZone] = useState(initial ?? DEFAULT_WORKSPACE_TIME_ZONE);
  const save = useMutation({
    mutationFn: () => api('/workspaces/time-zone', { method: 'PATCH', ...jsonBody({ timeZone }) }),
    onSuccess: () => window.location.reload(),
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>工作区业务时区</DialogTitle>
          <DialogDescription>任务到期、仪表盘行动指标、合同签署与到期，以及履约、续约、回访和纪要日期均采用此时区。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
          <EntityFormField label="业务时区" required error={save.error?.message}>
            {(attrs) => (
              <>
                <Input {...attrs} list={`${attrs.id}-options`} value={timeZone} maxLength={100}
                  autoComplete="off" disabled={save.isPending} placeholder="Asia/Shanghai"
                  onChange={(event) => { setTimeZone(event.target.value); save.reset(); }} />
                <datalist id={`${attrs.id}-options`}>
                  {examples.map((zone) => <option key={zone} value={zone} />)}
                </datalist>
              </>
            )}
          </EntityFormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>取消</Button>
            <Button type="submit" disabled={!timeZone.trim() || save.isPending}>{save.isPending ? '正在保存…' : '保存时区'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
