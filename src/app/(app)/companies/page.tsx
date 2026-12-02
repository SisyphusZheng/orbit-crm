'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Building2, CalendarDays, Link2, Plus, Tag, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { CompanyDialog } from '@/components/entities/company-dialog';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import type { AnyRecord } from '@/components/records/record-types';
import type { RecordSheetProps } from '@/components/records/record-sheet';
import { Button } from '@/components/ui/button';
import { api, buildQuery } from '@/lib/api-client';
import { avatarColor, formatDate } from '@/lib/format';
import { invalidateEntityWrite, queryKeys } from '@/lib/query-keys';
import type { Company, Paginated } from '@/lib/types';

const RecordSheet = dynamic<RecordSheetProps>(
  () => import('@/components/records/record-sheet').then((mod) => mod.RecordSheet),
  { ssr: false },
);

const PAGE_SIZE = 20;

const isCompany = (record: AnyRecord): record is Company => 'domain' in record;

/** useSearchParams 需要 Suspense 边界（Next 16 推荐） */
export default function CompaniesPage() {
  return (
    <Suspense fallback={<PageLoading title="公司" />}>
      <CompaniesContent />
    </Suspense>
  );
}

function CompaniesContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);

  // 详情抽屉由 URL ?record= 驱动：链接可分享，收藏跳转复用同一参数
  const recordId = searchParams.get('record');
  function openRecord(id: string | null) {
    router.replace(id ? `${pathname}?record=${id}` : pathname);
  }

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  // 搜索防抖 300ms，输入变化时回到第一页
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const sortBy = sorting[0]?.id;
  const order = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;

  const listQuery = useQuery({
    queryKey: queryKeys.companies.list(page, search, sortBy, order),
    queryFn: () =>
      api<Paginated<Company>>(
        `/companies${buildQuery({ page, pageSize: PAGE_SIZE, search, sortBy, order })}`,
      ),
  });

  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/companies/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateEntityWrite(queryClient, queryKeys.companies.all);
      setDeleteTarget(null);
      toast.success('公司已删除');
    },
    onError: (error) => toast.error(error.message),
  });

  const columns: ColumnDef<Company, unknown>[] = [
    {
      accessorKey: 'name',
      header: '名称',
      enableSorting: true,
      meta: { icon: Building2 },
      cell: ({ row }) => (
        <div className="flex min-w-0 max-w-[20rem] items-center gap-2">
          <span
            className={`flex size-6 shrink-0 items-center justify-center rounded text-xs font-semibold ${avatarColor(row.original.id)}`}
            aria-hidden="true"
          >
            {row.original.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate font-medium" title={row.original.name}>
            {row.original.name}
          </span>
        </div>
      ),
    },
    {
      accessorKey: 'domain',
      header: '域名',
      enableSorting: true,
      meta: { icon: Link2 },
      cell: ({ row }) =>
        row.original.domain ? (
          <span
            className="inline-flex max-w-[15rem] items-center text-sm text-muted-foreground"
            title={row.original.domain}
          >
            <span className="truncate">{row.original.domain}</span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      accessorKey: 'industry',
      header: '行业',
      enableSorting: true,
      meta: { icon: Tag },
      cell: ({ row }) => row.original.industry ?? '—',
    },
    {
      accessorKey: 'employees',
      header: '规模',
      enableSorting: true,
      meta: { align: 'right', icon: Users },
      cell: ({ row }) => (row.original.employees ? `${row.original.employees} 人` : '—'),
    },
    {
      accessorKey: 'createdAt',
      header: '创建时间',
      enableSorting: true,
      meta: { icon: CalendarDays },
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({ row }) => (
        <div
          className="pointer-events-none max-sm:pointer-events-auto max-sm:opacity-100 flex justify-end gap-1 opacity-0 transition-opacity group-hover/row:pointer-events-auto group-hover/row:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            aria-label={`编辑公司「${row.original.name}」`}
            onClick={() => {
              setEditing(row.original);
              setDialogOpen(true);
            }}
          >
            编辑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-destructive hover:text-destructive"
            disabled={deleteMutation.isPending}
            aria-label={`删除公司「${row.original.name}」`}
            onClick={() => setDeleteTarget(row.original)}
          >
            删除
          </Button>
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="公司"
        description="管理客户企业档案"
        icon={Building2}
        actions={
          <Button onClick={openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            新建公司
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={listQuery.data?.items ?? []}
        total={listQuery.data?.total ?? 0}
        page={page}
        pageSize={PAGE_SIZE}
        sorting={sorting}
        onSortingChange={setSorting}
        onPageChange={setPage}
        search={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="搜索公司名称、域名、行业…"
        isLoading={listQuery.isPending}
        error={listQuery.isError ? (listQuery.error as Error).message : null}
        onRetry={() => void listQuery.refetch()}
        onRowClick={(row) => openRecord(row.id)}
        entityLabel="公司"
        onCreate={openCreate}
        createLabel="新增公司"
        emptyLabel="还没有公司"
        emptyHint="新建第一家公司后，可以继续添加联系人与商机。"
        emptyAction={
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-3.5" aria-hidden="true" />
            新建公司
          </Button>
        }
      />

      {dialogOpen && (
        <CompanyDialog
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) setEditing(null);
          }}
          defaultValues={editing}
        />
      )}

      {recordId && (
        <RecordSheet
          targetType="company"
          targetId={recordId}
          onClose={() => openRecord(null)}
          onEdit={(record) => {
            if (!isCompany(record)) return;
            setEditing(record);
            setDialogOpen(true);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`删除公司「${deleteTarget?.name ?? ''}」？`}
        description="删除后不可恢复，该公司的备注、任务与收藏会一并清理，时间线作为历史保留。"
        confirmLabel="删除"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}
