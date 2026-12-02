import type { ComponentProps, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';

export function StatusBadge({ label, variant }: { label: ReactNode; variant: ComponentProps<typeof Badge>['variant'] }) {
  return <Badge variant={variant}>{label}</Badge>;
}
