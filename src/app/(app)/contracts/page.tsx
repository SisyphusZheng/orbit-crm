'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { FileText, Plus } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ContractDraftDialog } from '@/components/contracts/contract-draft-dialog';
import { ContractStatusBadge, formatContractFee, type ContractSummary } from '@/components/contracts/contract-record';
import { ContractSheet } from '@/components/contracts/contract-sheet';
import { DataTable } from '@/components/data-table/data-table';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { Button } from '@/components/ui/button';
import { api, buildQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import type { Paginated } from '@/lib/types';

const PAGE_SIZE = 20;
const columns: ColumnDef<ContractSummary, unknown>[] = [
  {
    accessorKey: 'name',
    header: '合同名称',
    cell: ({ row }) => <span className="block max-w-56 truncate font-medium" title={row.original.name}>{row.original.name}</span>,
  },
  { accessorKey: 'number', header: '合同编号' },
  {
    accessorKey: 'company',
    header: '客户公司',
    enableSorting: false,
    cell: ({ row }) => <span className="block max-w-48 truncate" title={row.original.company.name}>{row.original.company.name}</span>,
  },
  { accessorKey: 'status', header: '状态', enableSorting: false, cell: ({ row }) => <ContractStatusBadge status={row.original.status} /> },
  {
    accessorKey: 'annualFee',
    header: '年费（人民币元）',
    meta: { align: 'right' },
    cell: ({ row }) => formatContractFee(row.original.annualFee),
  },
  { accessorKey: 'endsOn', header: '到期日期', cell: ({ row }) => formatDate(row.original.endsOn) },
];

export default function ContractsPage() {
  return (
    <Suspense fallback={<PageLoading title="合同台账" />}>
      <ContractsContent />
    </Suspense>
  );
}

function ContractsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const recordId = params.get('record');
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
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
    queryKey: queryKeys.contracts.list(page, search, sortBy, order),
    queryFn: ({ signal }) => api<Paginated<ContractSummary>>(
      `/contracts${buildQuery({ page, pageSize: PAGE_SIZE, search, sortBy, order })}`,
      { signal },
    ),
  });

  function openRecord(id: string | null) {
    router.replace(id ? `${pathname}${buildQuery({ record: id })}` : pathname, { scroll: false });
  }

  return (
    <PageContainer>
      <PageHeader
        title="合同台账"
        description="登记合同、签署凭据与履约期限"
        icon={FileText}
        actions={<Button onClick={() => setCreating(true)}><Plus aria-hidden="true" />新建合同</Button>}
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
        searchPlaceholder="搜索合同名称、编号、客户公司…"
        isLoading={list.isPending}
        error={list.error?.message}
        onRetry={() => void list.refetch()}
        onRowClick={(row) => openRecord(row.id)}
        entityLabel="合同"
        onCreate={() => setCreating(true)}
        createLabel="新增合同"
        emptyLabel="还没有合同"
      />
      {recordId && <ContractSheet key={recordId} id={recordId} onClose={() => openRecord(null)} />}
      {creating && (
        <ContractDraftDialog
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            openRecord(id);
          }}
        />
      )}
    </PageContainer>
  );
}
