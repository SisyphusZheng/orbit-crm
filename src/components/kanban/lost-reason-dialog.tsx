'use client';

import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { stageLabel } from '@/components/records/stage-label';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_LOST_REASON,
  LOST_REASON_OPTIONS,
  type LostReason,
} from '@/lib/lost-reasons';

/**
 * 移入 Lost 阶段时的输单原因弹窗（必选，默认「其他」）。
 * 组件按需挂载：父层用 key={opportunityId+stageId} 保证每次打开都是干净状态。
 */
export function LostReasonDialog({
  opportunityName,
  stageName,
  pending,
  onCancel,
  onConfirm,
}: {
  opportunityName: string;
  stageName: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: (lostReason: LostReason) => void;
}) {
  const [reason, setReason] = useState<LostReason>(DEFAULT_LOST_REASON);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>移入「{stageLabel(stageName)}」</DialogTitle>
          <DialogDescription>
            「{opportunityName}」将被标记为输单。请选择输单原因，该原因会写入时间线并参与复盘统计。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="lost-reason">输单原因</Label>
          <Select value={reason} onValueChange={(value) => setReason(value as LostReason)}>
            <SelectTrigger id="lost-reason" className="w-full">
              <SelectValue placeholder="选择原因" />
            </SelectTrigger>
            <SelectContent>
              {LOST_REASON_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            取消
          </Button>
          <Button onClick={() => onConfirm(reason)} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            确认移入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
