'use client';

import { personName } from '@/lib/types';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api, buildQuery } from '@/lib/api-client';
import { invalidateEntityWrite, queryKeys } from '@/lib/query-keys';
import type { Company, Paginated, Person } from '@/lib/types';
import { personCreateSchema } from '@/server/api/schemas';

type FormValues = z.input<typeof personCreateSchema>;

const NONE = '__none__';

export function PersonDialog({
  open,
  onOpenChange,
  defaultValues,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultValues?: Person | null;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(defaultValues);

  const form = useForm<FormValues>({
    resolver: zodResolver(personCreateSchema),
    defaultValues: { firstName: '', lastName: '', email: '', phone: '', jobTitle: '', companyId: null },
  });

  const selectedCompanyId = useWatch({ control: form.control, name: 'companyId' });

  // 所属公司下拉数据
  const companiesQuery = useQuery({
    queryKey: queryKeys.companies.select,
    enabled: open,
    queryFn: () => api<Paginated<Company>>(`/companies${buildQuery({ pageSize: 100 })}`),
  });

  useEffect(() => {
    if (open) {
      form.reset(
        defaultValues
          ? {
              firstName: defaultValues.firstName,
              lastName: defaultValues.lastName ?? '',
              email: defaultValues.email ?? '',
              phone: defaultValues.phone ?? '',
              jobTitle: defaultValues.jobTitle ?? '',
              companyId: defaultValues.companyId,
            }
          : { firstName: '', lastName: '', email: '', phone: '', jobTitle: '', companyId: null },
      );
    }
  }, [open, defaultValues, form]);

  const saveMutation = useMutation({
    mutationFn: (values: FormValues) =>
      isEdit
        ? api(`/people/${defaultValues!.id}`, { method: 'PATCH', body: JSON.stringify(values) })
        : api('/people', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      invalidateEntityWrite(queryClient, queryKeys.people.all);
      toast.success(isEdit ? '联系人已更新' : '联系人已创建');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? `编辑「${defaultValues ? personName(defaultValues) : ''}」` : '新建联系人'}
          </DialogTitle>
        </DialogHeader>
        <form
          className="grid grid-cols-2 gap-x-4 gap-y-3.5"
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <div className="space-y-1.5">
            <Label htmlFor="person-first-name">名 *</Label>
            <Input id="person-first-name" placeholder="三" maxLength={60} aria-invalid={Boolean(form.formState.errors.firstName)} aria-describedby={form.formState.errors.firstName ? "person-first-name-error" : undefined} {...form.register('firstName')} />
            {form.formState.errors.firstName && (
              <p id="person-first-name-error" role="alert" className="text-xs text-destructive">{form.formState.errors.firstName.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-last-name">姓</Label>
            <Input id="person-last-name" placeholder="张" maxLength={200} aria-invalid={Boolean(form.formState.errors.lastName)} aria-describedby={form.formState.errors.lastName ? "person-last-name-error" : undefined} {...form.register('lastName')} />
            {form.formState.errors.lastName && <p id="person-last-name-error" role="alert" className="text-xs text-destructive">{form.formState.errors.lastName.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-email">邮箱</Label>
            <Input id="person-email" type="email" placeholder="san@acme.com" maxLength={200} aria-invalid={Boolean(form.formState.errors.email)} aria-describedby={form.formState.errors.email ? "person-email-error" : undefined} {...form.register('email')} />
            {form.formState.errors.email && <p id="person-email-error" role="alert" className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-phone">电话</Label>
            <Input id="person-phone" placeholder="138****" maxLength={200} aria-invalid={Boolean(form.formState.errors.phone)} aria-describedby={form.formState.errors.phone ? "person-phone-error" : undefined} {...form.register('phone')} />
            {form.formState.errors.phone && <p id="person-phone-error" role="alert" className="text-xs text-destructive">{form.formState.errors.phone.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-job-title">职位</Label>
            <Input id="person-job-title" placeholder="采购总监" maxLength={200} aria-invalid={Boolean(form.formState.errors.jobTitle)} aria-describedby={form.formState.errors.jobTitle ? "person-job-title-error" : undefined} {...form.register('jobTitle')} />
            {form.formState.errors.jobTitle && <p id="person-job-title-error" role="alert" className="text-xs text-destructive">{form.formState.errors.jobTitle.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-company">所属公司</Label>
            <Select
              value={selectedCompanyId ?? NONE}
              onValueChange={(value) =>
                form.setValue('companyId', value === NONE ? null : value, { shouldValidate: true })
              }
            >
              <SelectTrigger id="person-company" className="w-full">
                <SelectValue placeholder="选择公司" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>无</SelectItem>
                {companiesQuery.data?.items.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="col-span-2 mt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? '保存' : '创建'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
