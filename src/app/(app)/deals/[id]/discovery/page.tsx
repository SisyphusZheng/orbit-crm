'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { EntityFormField } from '@/components/common/entity-form-field';
import { ErrorState } from '@/components/common/error-state';
import { RecordRelationField, type RecordChoice } from '@/components/common/record-relation-field';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { RecordLinkChip } from '@/components/records/record-links';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, buildQuery, jsonBody } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { personName, type Person } from '@/lib/types';
import {
  discoverySchema, needsPilotApproval, PILOT_MODES, PILOT_RESULTS, PROCUREMENT_ROLES,
  type DiscoveryInput, type PilotMode, type ProcurementRoleInput,
} from '@/server/domain/deal-discovery';

type RoleEntry = ProcurementRoleInput & Pick<Person, 'firstName' | 'lastName'>;
type DiscoveryPageData = {
  name: string;
  companyId: string | null;
  discovery: DiscoveryInput | null;
  roleAssignments: RoleEntry[];
  canEdit: boolean;
  canApprovePilot: boolean;
  pilotApprovedBy: string | null;
};

const selectClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm';

export default function DiscoveryPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: queryKeys.deals.discovery(id),
    queryFn: ({ signal }) => api<DiscoveryPageData>(`/opportunities/${encodeURIComponent(id)}/discovery`, { signal }),
    retry: false,
  });
  if (query.isPending) return <PageLoading title="需求发现与试点" />;
  if (query.isError) return <ErrorState title="商机信息加载失败" message={query.error.message} onRetry={() => void query.refetch()} />;

  return (
    <PageContainer>
      <PageHeader
        title="需求发现与试点"
        description={query.data.name}
        icon={ClipboardList}
        actions={<Button asChild variant="outline"><Link href={`/deals${buildQuery({ record: id })}`}>返回商机</Link></Button>}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <DiscoveryForm key={query.data.discovery?.revision ?? 0} id={id} data={query.data} />
        <ProcurementRoles id={id} data={query.data} />
      </div>
    </PageContainer>
  );
}

function DiscoveryForm({ id, data }: { id: string; data: DiscoveryPageData }) {
  const initial = data.discovery;
  const [pilotMode, setPilotMode] = useState<PilotMode>(initial?.pilotMode ?? 'undecided');
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (value: DiscoveryInput) =>
      api(`/opportunities/${id}/discovery`, { method: 'PATCH', ...jsonBody(value) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.discovery(id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.record.detail('opportunity', id) }),
      ]);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const value = discoverySchema.safeParse({
      ...Object.fromEntries(form),
      nextDecisionOn: form.get('nextDecisionOn') || null,
      pilotMode,
      pilotReason: form.get('pilotReason') ?? initial?.pilotReason,
      revision: initial?.revision ?? 0,
    });
    if (!value.success) {
      setError(value.error.issues[0]?.message ?? '请检查输入内容');
      return;
    }
    save.mutate(value.data);
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-lg border p-4 sm:p-5">
      <fieldset disabled={!data.canEdit || save.isPending} className="min-w-0 space-y-5">
        <div className="space-y-3">
          <h2 className="text-base font-semibold">客户需求</h2>
          <EntityFormField label="待解决需求">
            {(attrs) => <Textarea {...attrs} name="requirement" maxLength={2000} defaultValue={initial?.requirement ?? ''} />}
          </EntityFormField>
          <EntityFormField label="出处">
            {(attrs) => <Input {...attrs} name="sourceReference" maxLength={160} placeholder="例如客户纪要 2026-12-01" defaultValue={initial?.sourceReference ?? ''} />}
          </EntityFormField>
          <EntityFormField label="客户原话">
            {(attrs) => <Textarea {...attrs} name="sourceExcerpt" maxLength={5000} defaultValue={initial?.sourceExcerpt ?? ''} />}
          </EntityFormField>
        </div>
        <div className="space-y-3 border-t pt-4">
          <h2 className="text-base font-semibold">下一决策</h2>
          <EntityFormField label="决策内容">
            {(attrs) => <Textarea {...attrs} name="nextDecision" maxLength={500} defaultValue={initial?.nextDecision ?? ''} />}
          </EntityFormField>
          <EntityFormField label="预计决策日期">
            {(attrs) => <Input {...attrs} type="date" name="nextDecisionOn" max="9999-12-31" defaultValue={initial?.nextDecisionOn ?? ''} />}
          </EntityFormField>
        </div>
        <div className="space-y-3 border-t pt-4">
          <h2 className="text-base font-semibold">试点</h2>
          <EntityFormField label="试点要求">
            {(attrs) => (
              <select {...attrs} className={selectClass} value={pilotMode}
                disabled={!data.canApprovePilot && needsPilotApproval(pilotMode)}
                onChange={(event) => setPilotMode(event.target.value as PilotMode)}>
                {Object.entries(PILOT_MODES).map(([value, label]) => (
                  <option key={value} value={value} disabled={!data.canApprovePilot && needsPilotApproval(value as PilotMode)}>{label}</option>
                ))}
              </select>
            )}
          </EntityFormField>
          {pilotMode === 'required' && (
            <>
              <EntityFormField label="试点范围" required>
                {(attrs) => <Textarea {...attrs} name="pilotScope" maxLength={2000} defaultValue={initial?.pilotScope ?? ''} />}
              </EntityFormField>
              <EntityFormField label="验收标准" required>
                {(attrs) => <Textarea {...attrs} name="pilotCriteria" maxLength={2000} defaultValue={initial?.pilotCriteria ?? ''} />}
              </EntityFormField>
              <EntityFormField label="试点结论">
                {(attrs) => (
                  <select {...attrs} className={selectClass} name="pilotResult" defaultValue={initial?.pilotResult ?? 'pending'}>
                    {Object.entries(PILOT_RESULTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                )}
              </EntityFormField>
            </>
          )}
          {needsPilotApproval(pilotMode) && (
            <>
              <EntityFormField label="批准理由" required>
                {(attrs) => <Textarea {...attrs} name="pilotReason" maxLength={1000} readOnly={!data.canApprovePilot} defaultValue={initial?.pilotReason ?? ''} />}
              </EntityFormField>
              {initial?.pilotMode === pilotMode && data.pilotApprovedBy && (
                <p className="text-sm text-muted-foreground">批准人 {data.pilotApprovedBy}</p>
              )}
            </>
          )}
        </div>
      </fieldset>
      {(error || save.isError) && <p role="alert" className="text-sm text-destructive">{error ?? save.error?.message}</p>}
      {data.canEdit && <Button type="submit" disabled={save.isPending}>{save.isPending ? '正在保存…' : '保存需求与试点'}</Button>}
    </form>
  );
}

function ProcurementRoles({ id, data }: { id: string; data: DiscoveryPageData }) {
  const queryClient = useQueryClient();
  const ref = useRef<HTMLSelectElement>(null);
  const [contact, setContact] = useState<RecordChoice | null>(null);
  const [role, setRole] = useState<ProcurementRoleInput['role']>('advisor');
  const roles = useMutation({
    mutationFn: ({ selection, remove }: { selection: ProcurementRoleInput; remove?: boolean }) =>
      remove
        ? api(`/opportunities/${id}/discovery/roles${buildQuery(selection)}`, { method: 'DELETE' })
        : api(`/opportunities/${id}/discovery/roles`, { method: 'POST', ...jsonBody(selection) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.deals.discovery(id) }),
  });
  return (
    <section className="space-y-4 self-start rounded-lg border p-4 sm:p-5">
      <h2 className="text-base font-semibold">采购角色</h2>
      {data.roleAssignments.length === 0 && <p className="text-sm text-muted-foreground">暂无采购角色</p>}
      <ul className="space-y-2">
        {data.roleAssignments.map((item) => (
          <li key={`${item.personId}-${item.role}`} className="flex flex-wrap items-center gap-2">
            <RecordLinkChip targetType="person" id={item.personId}>{personName(item)}</RecordLinkChip>
            <Badge variant="outline">{PROCUREMENT_ROLES[item.role]}</Badge>
            {data.canEdit && (
              <Button type="button" variant="ghost" size="xs" disabled={roles.isPending}
                aria-label={`移除${personName(item)}的${PROCUREMENT_ROLES[item.role]}角色`}
                onClick={() => roles.mutate({ selection: { personId: item.personId, role: item.role }, remove: true })}>移除</Button>
            )}
          </li>
        ))}
      </ul>
      {data.canEdit && (
        <form className="space-y-3 border-t pt-4" onSubmit={(event) => {
          event.preventDefault();
          if (contact) roles.mutate({ selection: { personId: contact.id, role } });
        }}>
          <RecordRelationField label="客户联系人" path="people" companyId={data.companyId ?? undefined}
            required selectRef={ref} selection={contact} onSelect={setContact} />
          <EntityFormField label="采购角色">
            {(attrs) => (
              <select {...attrs} className={selectClass} value={role} onChange={(event) => setRole(event.target.value as ProcurementRoleInput['role'])}>
                {Object.entries(PROCUREMENT_ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            )}
          </EntityFormField>
          {roles.isError && <p role="alert" className="text-sm text-destructive">{roles.error.message}</p>}
          <Button type="submit" variant="outline" disabled={!contact || roles.isPending}>添加采购角色</Button>
        </form>
      )}
    </section>
  );
}
