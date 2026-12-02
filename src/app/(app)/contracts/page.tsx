'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { FileText, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ContractDraftDialog } from '@/components/contracts/contract-draft-dialog';
import { ContractStatusBadge, formatContractFee, type ContractSummary } from '@/components/contracts/contract-record';
import { ContractSheet } from '@/components/contracts/contract-sheet';
import { DataTable } from '@/components/data-table/data-table';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { Button } from '@/components/ui/button';
import { api, buildQuery, jsonBody } from '@/lib/api-client';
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
  const client = useQueryClient();
  const pathname = usePathname();
  const params = useSearchParams();
  const recordId = params.get('record');
  const companyId = params.get('companyId');
  const renewalDue = params.get('renewalDue') === '1' ? '1' : undefined;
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
    queryKey: queryKeys.contracts.list(page, search, sortBy, order, companyId, renewalDue),
    queryFn: ({ signal }) => api<Paginated<ContractSummary> & { canBackfill: boolean }>(
      `/contracts${buildQuery({ page, pageSize: PAGE_SIZE, search, sortBy, order, companyId, renewalDue })}`,
      { signal },
    ),
  });

  const backfill = useMutation({
    mutationFn: () => api<{ results: { contractId: string }[]; remaining: number }>('/contracts/renewal-due/run', {
      method: 'POST',
      ...jsonBody({ companyId: companyId ?? undefined, search }),
    }),
    onSuccess: async ({ results, remaining }) => {
      setPage(1);
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.contracts.all }),
        client.invalidateQueries({ queryKey: queryKeys.deals.all }),
        client.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ]);
      toast.success(remaining ? `已补跑 ${results.length} 份合同，剩余 ${remaining} 份待处理` : `已补跑 ${results.length} 份合同`);
    },
  });

  function openRecord(id: string | null) {
    router.replace(`${pathname}${buildQuery({ record: id, companyId, renewalDue })}`, { scroll: false });
  }

  return (
    <PageContainer>
      <PageHeader
        title="合同台账"
        description={renewalDue ? '显示进入到期前 90 天窗口且尚未生成续约商机的已签合同。' : '登记合同、签署凭据与履约期限'}
        icon={FileText}
        actions={<>
          <Button variant="outline" asChild>
            <Link href={`/contracts${buildQuery({ companyId, renewalDue: renewalDue ? undefined : '1' })}`}>
              {renewalDue ? '返回合同台账' : '待生成续约'}
            </Link>
          </Button>
          {companyId && <>
            <Button variant="outline" asChild><Link href={`/companies?record=${companyId}`}>回到客户</Link></Button>
            <Button variant="outline" asChild><Link href="/contracts">全部合同</Link></Button>
          </>}
          {renewalDue && list.data?.canBackfill && list.data.total > 0 && (
            <Button onClick={() => backfill.mutate()} disabled={backfill.isPending || searchInput.trim() !== search}>
              {backfill.isPending ? '正在补跑…' : '补跑续约商机'}
            </Button>
          )}
          <Button onClick={() => setCreating(true)}><Plus aria-hidden="true" />新建合同</Button>
        </>}
      />
      {backfill.isError && <p role="alert" className="text-sm text-destructive">{backfill.error.message}</p>}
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
