'use client';

import { stageLabel } from '@/components/records/stage-label';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { DatePicker } from '@/components/common/date-picker';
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
import {
  personName,
  type Company,
  type Opportunity,
  type Paginated,
  type Person,
  type PipelineStage,
} from '@/lib/types';
import { MAX_OPPORTUNITY_AMOUNT, opportunityCreateSchema } from '@/server/api/schemas';

type FormValues = z.input<typeof opportunityCreateSchema>;

const NONE = '__none__';

export function OpportunityDialog({
  open,
  onOpenChange,
  defaultValues,
  defaultStageId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultValues?: Opportunity | null;
  /** 新建时预选阶段（看板列底「+ 新建」传入） */
  defaultStageId?: string | null;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(defaultValues);

  const form = useForm<FormValues>({
    resolver: zodResolver(opportunityCreateSchema),
    defaultValues: {
      name: '',
      stageId: '',
      amount: null,
      companyId: null,
      contactId: null,
      expectedCloseDate: null,
    },
  });

  const stagesQuery = useQuery({
    queryKey: queryKeys.pipelineStages,
    enabled: open,
    queryFn: () => api<PipelineStage[]>('/pipeline-stages'),
  });
  const companiesQuery = useQuery({
    queryKey: queryKeys.companies.select,
    enabled: open,
    queryFn: () => api<Paginated<Company>>(`/companies${buildQuery({ pageSize: 100 })}`),
  });
  const peopleQuery = useQuery({
    queryKey: queryKeys.people.select,
    enabled: open,
    queryFn: () => api<Paginated<Person>>(`/people${buildQuery({ pageSize: 100 })}`),
  });

  const selectedCompanyId = useWatch({ control: form.control, name: 'companyId' });
  const selectedStageId = useWatch({ control: form.control, name: 'stageId' });
  const selectedContactId = useWatch({ control: form.control, name: 'contactId' });
  const expectedCloseDate = useWatch({ control: form.control, name: 'expectedCloseDate' });
  const contactOptions = peopleQuery.data?.items.filter(
    (person) => !selectedCompanyId || person.companyId === selectedCompanyId,
  );

  useEffect(() => {
    if (open) {
      form.reset(
        defaultValues
          ? {
              name: defaultValues.name,
              stageId: defaultValues.stageId,
              amount: defaultValues.amount,
              companyId: defaultValues.companyId,
              contactId: defaultValues.contactId,
              expectedCloseDate: defaultValues.expectedCloseDate ?? null,
            }
          : {
              name: '',
              stageId: defaultStageId ?? stagesQuery.data?.[0]?.id ?? '',
              amount: null,
              companyId: null,
              contactId: null,
              expectedCloseDate: null,
            },
      );
    }
  }, [open, defaultValues, defaultStageId, form, stagesQuery.data]);

  // 联系人选项变化后，若当前联系人不在列表中则清空
  useEffect(() => {
    const currentContactId = form.getValues('contactId');
    if (currentContactId && !contactOptions?.some((person) => person.id === currentContactId)) {
      form.setValue('contactId', null);
    }
  }, [selectedCompanyId, contactOptions, form]);

  const saveMutation = useMutation({
    mutationFn: (values: FormValues) =>
      isEdit
        ? api(`/opportunities/${defaultValues!.id}`, { method: 'PATCH', body: JSON.stringify(values) })
        : api('/opportunities', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      // 商机列表/看板 + 记录详情 + dashboard（KPI/管道/赢单率）
      invalidateEntityWrite(queryClient, queryKeys.deals.all);
      toast.success(isEdit ? '商机已更新' : '商机已创建');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? `编辑「${defaultValues?.name}」` : '新建商机'}</DialogTitle>
        </DialogHeader>
        <form
          className="grid grid-cols-2 gap-x-4 gap-y-3.5"
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="opportunity-name">商机名称 *</Label>
            <Input id="opportunity-name" placeholder="例如：Acme 年度采购合同" maxLength={160} aria-invalid={Boolean(form.formState.errors.name)} aria-describedby={form.formState.errors.name ? "opportunity-name-error" : undefined} {...form.register('name')} />
            {form.formState.errors.name && (
              <p id="opportunity-name-error" role="alert" className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opportunity-stage">阶段 *</Label>
            <Select value={selectedStageId} onValueChange={(value) => form.setValue('stageId', value, { shouldValidate: true })}>
              <SelectTrigger id="opportunity-stage" aria-invalid={Boolean(form.formState.errors.stageId)} aria-describedby={form.formState.errors.stageId ? "opportunity-stage-error" : undefined} className="w-full">
                <SelectValue placeholder="选择阶段" />
              </SelectTrigger>
              <SelectContent>
                {stagesQuery.data?.map((stage) => (
                  <SelectItem key={stage.id} value={stage.id}>
                    {stageLabel(stage.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.stageId && (
              <p id="opportunity-stage-error" role="alert" className="text-xs text-destructive">{form.formState.errors.stageId.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opportunity-amount">金额（¥）</Label>
            <Input id="opportunity-amount" type="number" min="0" step="0.01" max={MAX_OPPORTUNITY_AMOUNT} aria-invalid={Boolean(form.formState.errors.amount)} aria-describedby={form.formState.errors.amount ? "opportunity-amount-error" : undefined} {...form.register('amount')} />
            {form.formState.errors.amount && <p id="opportunity-amount-error" role="alert" className="text-xs text-destructive">{form.formState.errors.amount.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opportunity-company">公司</Label>
            <Select
              value={selectedCompanyId ?? NONE}
              onValueChange={(value) =>
                form.setValue('companyId', value === NONE ? null : value, { shouldValidate: true })
              }
            >
              <SelectTrigger id="opportunity-company" className="w-full">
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
          <div className="space-y-1.5">
            <Label htmlFor="opportunity-contact">主要联系人</Label>
            <Select
              value={selectedContactId ?? NONE}
              onValueChange={(value) =>
                form.setValue('contactId', value === NONE ? null : value, { shouldValidate: true })
              }
            >
              <SelectTrigger id="opportunity-contact" className="w-full">
                <SelectValue placeholder="选择联系人" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>无</SelectItem>
                {contactOptions?.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {personName(person)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>预计成交日</Label>
            <DatePicker
              id="opportunity-close-date"
              value={expectedCloseDate ?? ''}
              onChange={(value) =>
                form.setValue('expectedCloseDate', value || null, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
              ariaLabel="预计成交日"
              placeholder="选择日期"
            />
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
