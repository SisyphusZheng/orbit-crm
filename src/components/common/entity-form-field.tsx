'use client';

import { useId, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';

type FieldAttributes = {
  id: string;
  required: boolean;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
};

export function EntityFormField({
  label,
  required = false,
  error,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: (attributes: FieldAttributes) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={className ? `space-y-1.5 ${className}` : 'space-y-1.5'}>
      <Label htmlFor={id}>
        {label}
        {required && <span aria-hidden="true" className="text-destructive">*</span>}
      </Label>
      {children({
        id,
        required,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? `${id}-error` : undefined,
      })}
      {error && <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
