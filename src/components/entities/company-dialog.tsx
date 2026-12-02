'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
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
import { api } from '@/lib/api-client';
import { invalidateEntityWrite, queryKeys } from '@/lib/query-keys';
import type { Company } from '@/lib/types';
import { companyCreateSchema } from '@/server/api/schemas';

type FormValues = z.input<typeof companyCreateSchema>;

/** 公司新建/编辑对话框：编辑模式由 defaultValues 判定 */
export function CompanyDialog({
  open,
  onOpenChange,
  defaultValues,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultValues?: Company | null;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(defaultValues);

  const form = useForm<FormValues>({
    resolver: zodResolver(companyCreateSchema),
    defaultValues: { name: '', domain: '', industry: '', phone: '', website: '', address: '', employees: null },
  });

  useEffect(() => {
    if (open) {
      form.reset(
        defaultValues
          ? {
              name: defaultValues.name,
              domain: defaultValues.domain ?? '',
              industry: defaultValues.industry ?? '',
              phone: defaultValues.phone ?? '',
              website: defaultValues.website ?? '',
              address: defaultValues.address ?? '',
              employees: defaultValues.employees,
            }
          : { name: '', domain: '', industry: '', phone: '', website: '', address: '', employees: null },
      );
    }
  }, [open, defaultValues, form]);

  const saveMutation = useMutation({
    mutationFn: (values: FormValues) =>
      isEdit
        ? api(`/companies/${defaultValues!.id}`, { method: 'PATCH', body: JSON.stringify(values) })
        : api('/companies', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      // 列表 + 所有记录详情 + dashboard 计数 + 侧栏收藏名 一次失效
      invalidateEntityWrite(queryClient, queryKeys.companies.all);
      toast.success(isEdit ? '公司已更新' : '公司已创建');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? `编辑「${defaultValues?.name}」` : '新建公司'}</DialogTitle>
        </DialogHeader>
        <form
          className="grid grid-cols-2 gap-x-4 gap-y-3.5"
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="company-name">名称 *</Label>
            <Input id="company-name" placeholder="公司名称" maxLength={120} aria-invalid={Boolean(form.formState.errors.name)} aria-describedby={form.formState.errors.name ? "company-name-error" : undefined} {...form.register('name')} />
            {form.formState.errors.name && (
              <p id="company-name-error" role="alert" className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-domain">域名</Label>
            <Input id="company-domain" placeholder="acme.com" maxLength={200} aria-invalid={Boolean(form.formState.errors.domain)} aria-describedby={form.formState.errors.domain ? "company-domain-error" : undefined} {...form.register('domain')} />
            {form.formState.errors.domain && <p id="company-domain-error" role="alert" className="text-xs text-destructive">{form.formState.errors.domain.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-industry">行业</Label>
            <Input id="company-industry" placeholder="互联网" maxLength={200} aria-invalid={Boolean(form.formState.errors.industry)} aria-describedby={form.formState.errors.industry ? "company-industry-error" : undefined} {...form.register('industry')} />
            {form.formState.errors.industry && <p id="company-industry-error" role="alert" className="text-xs text-destructive">{form.formState.errors.industry.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-phone">电话</Label>
            <Input id="company-phone" placeholder="010-1234-5678" maxLength={200} aria-invalid={Boolean(form.formState.errors.phone)} aria-describedby={form.formState.errors.phone ? "company-phone-error" : undefined} {...form.register('phone')} />
            {form.formState.errors.phone && <p id="company-phone-error" role="alert" className="text-xs text-destructive">{form.formState.errors.phone.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-website">网站</Label>
            <Input id="company-website" placeholder="https://acme.com" maxLength={200} aria-invalid={Boolean(form.formState.errors.website)} aria-describedby={form.formState.errors.website ? "company-website-error" : undefined} {...form.register('website')} />
            {form.formState.errors.website && <p id="company-website-error" role="alert" className="text-xs text-destructive">{form.formState.errors.website.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-employees">规模（人数）</Label>
            <Input id="company-employees" type="number" min="0" max={1_000_000} aria-invalid={Boolean(form.formState.errors.employees)} aria-describedby={form.formState.errors.employees ? "company-employees-error" : undefined} {...form.register('employees')} />
            {form.formState.errors.employees && <p id="company-employees-error" role="alert" className="text-xs text-destructive">{form.formState.errors.employees.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-address">地址</Label>
            <Input id="company-address" placeholder="北京市…" maxLength={200} aria-invalid={Boolean(form.formState.errors.address)} aria-describedby={form.formState.errors.address ? "company-address-error" : undefined} {...form.register('address')} />
            {form.formState.errors.address && <p id="company-address-error" role="alert" className="text-xs text-destructive">{form.formState.errors.address.message}</p>}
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
