'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { EntityFormField } from '@/components/common/entity-form-field';
import { RecordRelationField, type RecordChoice } from '@/components/common/record-relation-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { leadConvertSchema, type LeadConvertInput } from '@/server/domain/lead';
import type { LeadDetail } from './lead-record';

type CompanyMode = 'existing' | 'new';
type ContactMode = 'existing' | 'new' | 'none';
const selectClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm';

export function LeadConvertDialog({ lead, onClose }: { lead: LeadDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [companyMode, setCompanyMode] = useState<CompanyMode>('existing');
  const [contactMode, setContactMode] = useState<ContactMode>(lead.contactName ? 'existing' : 'none');
  const [company, setCompany] = useState<RecordChoice | null>(null);
  const [contact, setContact] = useState<RecordChoice | null>(null);
  const companyRef = useRef<HTMLSelectElement>(null);
  const contactRef = useRef<HTMLSelectElement>(null);
  const [error, setError] = useState<string | null>(null);
  const convert = useMutation({
    mutationFn: (value: LeadConvertInput) =>
      api<{ opportunityId: string; created: boolean }>(`/leads/${lead.id}/convert`, { method: 'POST', ...jsonBody(value) }),
    onSuccess: async ({ created }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.leads.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.companies.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.people.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ]);
      toast.success(created ? '已转化为商机' : '该线索已有对应商机');
      onClose();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (companyMode === 'existing' && !company) {
      setError('请选择客户公司');
      companyRef.current?.focus();
      return;
    }
    if (contactMode === 'existing' && !contact) {
      setError('请选择联系人，或选择暂不指定');
      contactRef.current?.focus();
      return;
    }

    const fields = new FormData(event.currentTarget);
    const dealCompany = companyMode === 'existing' ? { id: company?.id } : { name: fields.get('companyName') };
    let dealContact = null;
    if (contactMode === 'existing') dealContact = { id: contact?.id };
    if (contactMode === 'new') {
      dealContact = { firstName: fields.get('contactName'), email: fields.get('contactEmail') || null };
    }
    const result = leadConvertSchema.safeParse({ name: fields.get('name'), company: dealCompany, contact: dealContact });
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? '请检查转化信息');
      return;
    }
    convert.mutate(result.data);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !convert.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>转化为商机</DialogTitle>
          <DialogDescription>在首个进行中阶段建立商机，并保留来源和负责人。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <fieldset disabled={convert.isPending} className="min-w-0 space-y-4">
            <EntityFormField label="商机名称" required>
              {(attrs) => <Input {...attrs} name="name" maxLength={160} defaultValue={lead.title} />}
            </EntityFormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <EntityFormField label="公司登记方式">
                {(attrs) => (
                  <select {...attrs} className={selectClass} value={companyMode} onChange={(event) => {
                    const mode = event.target.value as CompanyMode;
                    setCompanyMode(mode);
                    setContact(null);
                    if (mode === 'new' && contactMode === 'existing') setContactMode(lead.contactName ? 'new' : 'none');
                  }}>
                    <option value="existing">复用已有公司</option>
                    <option value="new">新建公司</option>
                  </select>
                )}
              </EntityFormField>
              <EntityFormField label="联系人登记方式">
                {(attrs) => (
                  <select {...attrs} className={selectClass} value={contactMode} onChange={(event) => {
                    setContactMode(event.target.value as ContactMode);
                  }}>
                    <option value="none">暂不指定</option>
                    <option value="existing" disabled={companyMode === 'new'}>复用已有联系人</option>
                    <option value="new">新建联系人</option>
                  </select>
                )}
              </EntityFormField>
            </div>
            {companyMode === 'existing' ? (
              <RecordRelationField
                label="客户公司"
                path="companies"
                required
                selection={company}
                initialSearch={lead.companyName ?? ''}
                selectRef={companyRef}
                onSelect={(choice) => {
                  setCompany(choice);
                  setContact(null);
                }}
              />
            ) : (
              <EntityFormField label="公司名称" required>
                {(attrs) => <Input {...attrs} name="companyName" maxLength={120} defaultValue={lead.companyName ?? ''} />}
              </EntityFormField>
            )}
            {contactMode === 'existing' && (
              <RecordRelationField
                key={company?.id}
                label="客户联系人"
                path="people"
                companyId={company?.id}
                disabled={!company}
                required
                selection={contact}
                initialSearch={lead.contactName ?? ''}
                selectRef={contactRef}
                onSelect={setContact}
              />
            )}
            {contactMode === 'new' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <EntityFormField label="联系人姓名" required>
                  {(attrs) => <Input {...attrs} name="contactName" maxLength={60} defaultValue={lead.contactName ?? ''} />}
                </EntityFormField>
                <EntityFormField label="联系人邮箱">
                  {(attrs) => <Input {...attrs} type="email" name="contactEmail" maxLength={200} />}
                </EntityFormField>
              </div>
            )}
          </fieldset>
          {(error || convert.isError) && <p role="alert" className="text-sm text-destructive">{error ?? convert.error?.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={convert.isPending} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={convert.isPending}>{convert.isPending ? '正在转化…' : '确认转化'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
