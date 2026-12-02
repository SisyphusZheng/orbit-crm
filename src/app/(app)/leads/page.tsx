'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Plus, Sparkles } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { LeadCreateDialog } from '@/components/leads/lead-create-dialog';
import { LeadImportDialog } from '@/components/leads/lead-import-dialog';
import type { LeadSummary } from '@/components/leads/lead-record';
import { LeadSheet } from '@/components/leads/lead-sheet';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api, buildQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import type { Paginated } from '@/lib/types';
import { LEAD_STATUSES, type LeadStatus } from '@/server/domain/lead';

const PAGE_SIZE = 20;
const columns: ColumnDef<LeadSummary, unknown>[] = [
  {
    accessorKey: 'title', header: '线索名称',
    cell: ({ row }) => <span className="block max-w-56 truncate font-medium" title={row.original.title}>{row.original.title}</span>,
  },
  { accessorKey: 'channel', header: '来源渠道' },
  { accessorKey: 'companyName', header: '客户公司', enableSorting: false, cell: ({ row }) => row.original.companyName ?? '—' },
  {
    accessorKey: 'owner', header: '负责人', enableSorting: false,
    cell: ({ row }) => row.original.owner?.name ?? row.original.owner?.email ?? '—',
  },
  {
    accessorKey: 'status', header: '状态', enableSorting: false,
    cell: ({ row }) => <Badge variant="outline">{LEAD_STATUSES[row.original.status]}</Badge>,
  },
  { accessorKey: 'reviewOn', header: '复查日期', enableSorting: false, cell: ({ row }) => row.original.reviewOn ?? '—' },
  { accessorKey: 'createdAt', header: '登记日期', cell: ({ row }) => formatDate(row.original.createdAt) },
];

export default function LeadsPage() {
  return (
    <Suspense fallback={<PageLoading title="线索" />}>
      <LeadsContent />
    </Suspense>
  );
}

function LeadsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const recordId = useSearchParams().get('record');
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [status, setStatus] = useState<LeadStatus | ''>('');
  const sortBy = sorting[0]?.id;
  const order = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;

  useEffect(() => {
    const value = searchInput.trim();
    if (value === search) return;
    const timer = setTimeout(() => {
      setSearch(value);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  const list = useQuery({
    queryKey: queryKeys.leads.list(page, search, sortBy, order, status),
    queryFn: ({ signal }) => api<Paginated<LeadSummary>>(
      `/leads${buildQuery({ page, pageSize: PAGE_SIZE, search, sortBy, order, status })}`, { signal },
    ),
  });
  function openRecord(id: string | null) {
    router.replace(id ? `${pathname}${buildQuery({ record: id })}` : pathname, { scroll: false });
  }

  return (
    <PageContainer>
      <PageHeader
        title="线索"
        description="登记来源、分配负责人并转化商机"
        icon={Sparkles}
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setImporting(true)}>批量导入</Button>
            <Button onClick={() => setCreating(true)}><Plus aria-hidden="true" />登记线索</Button>
          </div>
        )}
      />
      <DataTable
        columns={columns}
        data={list.data?.items ?? []}
        total={list.data?.total ?? 0}
        page={page}
        pageSize={PAGE_SIZE}
        sorting={sorting}
        onSortingChange={setSorting}
        onPageChange={setPage}
        search={searchInput}
        onSearchChange={(value) => setSearchInput(value.slice(0, 100))}
        searchPlaceholder="搜索线索、来源渠道、来源记录号、客户公司…"
        isLoading={list.isPending}
        error={list.error?.message}
        onRetry={() => void list.refetch()}
        onRowClick={(row) => openRecord(row.id)}
        entityLabel="线索"
        onCreate={() => setCreating(true)}
        createLabel="登记线索"
        emptyLabel="还没有线索"
        toolbar={(
          <select aria-label="线索状态" value={status} className="h-8 rounded-md border border-input bg-background px-2 text-sm"
            onChange={(event) => { setPage(1); setStatus(event.target.value as LeadStatus | ''); }}>
            <option value="">全部状态</option>
            {Object.entries(LEAD_STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
      />
      {recordId && <LeadSheet key={recordId} id={recordId} onClose={() => openRecord(null)} />}
      {importing && <LeadImportDialog onClose={() => setImporting(false)} />}
      {creating && <LeadCreateDialog onClose={() => setCreating(false)} onSaved={(id) => {
        setCreating(false);
        openRecord(id);
      }} />}
    </PageContainer>
  );
}
