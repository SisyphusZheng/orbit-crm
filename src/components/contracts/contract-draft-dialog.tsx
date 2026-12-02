'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { RecordRelationField } from '@/components/common/record-relation-field';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { contractDraftSchema, type ContractDraftInput } from '@/server/domain/contract';
import type { ContractDetail, ContractLink } from './contract-record';

type Fields = {
  number: string;
  name: string;
  companyId: string;
  opportunityId: string;
  annualFee: string;
  startsOn: string;
  endsOn: string;
  scope: string;
};

export function ContractDraftDialog({
  detail: initialDetail,
  onClose,
  onSaved,
}: {
  detail?: ContractDetail;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [detail] = useState(initialDetail);
  const queryClient = useQueryClient();
  const form = useForm<Fields>({
    defaultValues: {
      number: detail?.number ?? '',
      name: detail?.name ?? '',
      companyId: detail?.company.id ?? '',
      opportunityId: detail?.opportunity?.id ?? '',
      annualFee: detail?.annualFee ?? '',
      startsOn: detail?.startsOn ?? '',
      endsOn: detail?.endsOn ?? '',
      scope: detail?.scope ?? '',
    },
  });
  const companyField = useController({ control: form.control, name: 'companyId' }).field;
  const opportunityField = useController({ control: form.control, name: 'opportunityId' }).field;
  const [companySelection, setCompanySelection] = useState<ContractLink | null>(detail?.company ?? null);
  const [opportunitySelection, setOpportunitySelection] = useState<ContractLink | null>(detail?.opportunity ?? null);

  const save = useMutation({
    mutationFn: (value: ContractDraftInput) => detail
      ? api<{ id: string }>(`/contracts/${detail.id}`, {
          method: 'PATCH', ...jsonBody({ ...value, revision: detail.revision }),
        })
      : api<{ id: string }>('/contracts', { method: 'POST', ...jsonBody(value) }),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.contracts.all });
      toast.success(detail ? '合同已保存' : '合同草稿已创建');
      onSaved(id);
    },
  });

  const submit = form.handleSubmit((fields) => {
    const result = contractDraftSchema.safeParse({
      ...fields,
      opportunityId: fields.opportunityId || null,
      annualFee: fields.annualFee.trim() || null,
      startsOn: fields.startsOn || null,
      endsOn: fields.endsOn || null,
      scope: fields.scope.trim() || null,
    });
    if (result.success) {
      save.mutate(result.data);
      return;
    }
    const [first, ...rest] = result.error.issues;
    for (const issue of [...rest, first]) {
      form.setError(issue.path[0] as keyof Fields, { message: issue.message }, { shouldFocus: issue === first });
    }
  });

  const { errors } = form.formState;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{detail ? '编辑合同草稿' : '新建合同'}</DialogTitle>
          <DialogDescription>填写合同及关联客户，签署后将锁定合同条款。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={submit}>
          <fieldset disabled={save.isPending} className="grid min-w-0 gap-4 sm:grid-cols-2">
            <EntityFormField label="合同编号" required error={errors.number?.message}>
              {(attrs) => <Input {...attrs} maxLength={80} {...form.register('number')} />}
            </EntityFormField>
            <EntityFormField label="合同名称" required error={errors.name?.message}>
              {(attrs) => <Input {...attrs} maxLength={160} {...form.register('name')} />}
            </EntityFormField>
            <RecordRelationField
              label="客户公司"
              path="companies"
              required
              selection={companySelection}
              selectRef={companyField.ref}
              onBlur={companyField.onBlur}
              error={errors.companyId?.message}
              onSelect={(company) => {
                setCompanySelection(company);
                companyField.onChange(company?.id ?? '');
                setOpportunitySelection(null);
                form.setValue('opportunityId', '');
              }}
            />
            <RecordRelationField
              key={companySelection?.id}
              label="关联商机"
              path="opportunities"
              companyId={companySelection?.id}
              disabled={!companySelection}
              selection={opportunitySelection}
              selectRef={opportunityField.ref}
              onBlur={opportunityField.onBlur}
              error={errors.opportunityId?.message}
              onSelect={(opportunity) => {
                setOpportunitySelection(opportunity);
                opportunityField.onChange(opportunity?.id ?? '');
              }}
            />
            <EntityFormField label="合同年费（人民币元／年）" className="sm:col-span-2" error={errors.annualFee?.message}>
              {(attrs) => <Input {...attrs} inputMode="decimal" maxLength={13} {...form.register('annualFee')} />}
            </EntityFormField>
            <EntityFormField label="生效日期" error={errors.startsOn?.message}>
              {(attrs) => <Input {...attrs} type="date" max="9999-12-31" {...form.register('startsOn')} />}
            </EntityFormField>
            <EntityFormField label="到期日期" error={errors.endsOn?.message}>
              {(attrs) => <Input {...attrs} type="date" max="9999-12-31" {...form.register('endsOn')} />}
            </EntityFormField>
            <EntityFormField label="合同范围" className="sm:col-span-2" error={errors.scope?.message}>
              {(attrs) => <Textarea {...attrs} maxLength={2000} {...form.register('scope')} />}
            </EntityFormField>
          </fieldset>
          {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>取消</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? '正在保存…' : '保存草稿'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
