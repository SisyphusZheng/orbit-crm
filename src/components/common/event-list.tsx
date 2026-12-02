import type { ReactNode } from 'react';

export interface EventListItem {
  id: string | number;
  title: ReactNode;
  time?: ReactNode;
  icon?: ReactNode;
  detail?: ReactNode;
}

/** Presentation only: callers own ordering, formatting, loading and errors. */
export function EventList({ items, empty }: { items: EventListItem[]; empty?: ReactNode }) {
  if (!items.length) return empty ?? null;
  return (
    <ol className="space-y-0">
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-2.5 py-1.5">
          {item.icon}
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            <p className="leading-snug wrap-anywhere">{item.title}</p>
            {item.time && <p className="text-xs text-muted-foreground-weak">{item.time}</p>}
            {item.detail}
          </div>
        </li>
      ))}
    </ol>
  );
}
