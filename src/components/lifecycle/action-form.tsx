'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { LifecycleActor } from '@/server/domain/lifecycle';

export function lifecyclePath(id: string) {
  return `/contracts/${encodeURIComponent(id)}/lifecycle`;
}



export function ActionForm({
  id, title, submitLabel, success, input, children, endpoint = lifecyclePath(id), variant = 'default',
}: {
  id: string;
  title?: string;
  submitLabel: string;
  success: string;
  input: (fields: FormData) => object;
  children?: ReactNode;
  endpoint?: string;
  variant?: 'default' | 'outline';
}) {
  const heading = useId();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (data: object) => api(endpoint, { method: 'POST', ...jsonBody(data) }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.contracts.all }),
        ...(endpoint.endsWith('/sales') ? [
          client.invalidateQueries({ queryKey: queryKeys.deals.all }),
          client.invalidateQueries({ queryKey: queryKeys.dashboard }),
        ] : []),
      ]);
      toast.success(success);
    },
  });

  return (
    <form
      method="post"
      className="min-w-0 space-y-4"
      aria-labelledby={title ? heading : undefined}
      aria-label={title ? undefined : submitLabel}
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(input(new FormData(event.currentTarget)));
      }}
    >
      {title && <h3 id={heading} className="text-sm font-medium">{title}</h3>}
      {children && <div className="space-y-3">{children}</div>}
      {mutation.isError && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
      <Button type="submit" variant={variant} disabled={mutation.isPending}>
        {mutation.isPending ? '正在保存…' : submitLabel}
      </Button>
    </form>
  );
}

export function fieldText(fields: FormData, key: string) {
  const value = fields.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

export function TextField({ label, name, initial, maxLength, multiline = false, decimal = false }: {
  label: string;
  name: string;
  initial?: string | null;
  maxLength: number;
  multiline?: boolean;
  decimal?: boolean;
}) {
  return (
    <EntityFormField label={label} required>
      {(props) => multiline
        ? <Textarea {...props} name={name} maxLength={maxLength} defaultValue={initial ?? undefined} />
        : <Input {...props} name={name} maxLength={maxLength} defaultValue={initial ?? undefined}
          inputMode={decimal ? 'decimal' : undefined} pattern={decimal ? '[0-9]{1,10}([.][0-9]{1,2})?' : undefined} />}
    </EntityFormField>
  );
}

export function DateField({ label, name = 'on', initial, min, max, required = true }: {
  label: string;
  name?: string;
  initial?: string | null;
  min?: string;
  max?: string;
  required?: boolean;
}) {
  return (
    <EntityFormField label={label} required={required}>
      {(props) => <Input {...props} type="date" name={name} defaultValue={initial ?? undefined} min={min} max={max} />}
    </EntityFormField>
  );
}

export function ActorField({ label, name, actors, initial }: {
  label: string;
  name: string;
  actors: LifecycleActor[];
  initial?: string;
}) {
  return (
    <EntityFormField label={label} required>
      {(props) => (
        <select
          {...props}
          name={name}
          defaultValue={actors.some((actor) => actor.id === initial) ? initial : ''}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">请选择</option>
          {actors.map((actor) => <option key={actor.id} value={actor.id}>{actor.name}</option>)}
        </select>
      )}
    </EntityFormField>
  );
}
