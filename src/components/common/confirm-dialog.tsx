'use client';

import { Loader2, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 标题，建议直接写结论：「删除公司「Acme Corp」？」 */
  title: string;
  /** 补充说明（影响面 / 不可撤销提示） */
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 破坏性操作（删除）用 true，普通确认用 false */
  destructive?: boolean;
  /** 提交中：禁用两个按钮并让确认按钮显示 spinner */
  loading?: boolean;
  onConfirm: () => void;
}

/**
 * 受控确认弹窗：替换全站的 window.confirm。
 * 使用方式：
 *   const [pending, setPending] = useState<Item | null>(null);
 *   <ConfirmDialog
 *     open={!!pending}
 *     onOpenChange={(next) => !next && setPending(null)}
 *     title={`删除「${pending?.name ?? ''}」？`}
 *     description="删除后不可恢复，关联的备注与任务会一并清理。"
 *     confirmLabel="删除"
 *     loading={deleteMutation.isPending}
 *     onConfirm={() => deleteMutation.mutate(pending!.id)}
 *   />
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  destructive = true,
  loading = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // 提交中不允许用遮罩/Esc 关掉，避免请求回来时组件已卸载
        if (!next && loading) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader className="gap-0 text-left">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-full',
                destructive
                  ? 'bg-destructive/10 text-destructive'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              <TriangleAlert className="size-4" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <DialogTitle className="text-base leading-snug">{title}</DialogTitle>
              {description ? (
                <DialogDescription className="mt-1.5 text-sm text-muted-foreground-weak">
                  {description}
                </DialogDescription>
              ) : null}
            </div>
          </div>
        </DialogHeader>
        <DialogFooter className="mt-1">
          <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            disabled={loading}
            aria-busy={loading || undefined}
            onClick={onConfirm}
          >
            {loading && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
