import type { ReactNode } from 'react';
import { Sheet } from '@/components/ui/sheet';

/** Slot-based shell; the caller owns the content, title, and actions. */
export function DetailSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>{children}</Sheet>;
}
