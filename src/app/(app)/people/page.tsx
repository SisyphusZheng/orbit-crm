'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Briefcase, Building2, Mail, Phone, Plus, User, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { PersonDialog } from '@/components/entities/person-dialog';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import type { AnyRecord } from '@/components/records/record-types';
import type { RecordSheetProps } from '@/components/records/record-sheet';
import { Button } from '@/components/ui/button';
import { api, buildQuery } from '@/lib/api-client';
import { avatarColor } from '@/lib/format';
import { invalidateEntityWrite, queryKeys } from '@/lib/query-keys';
import { personName, type Paginated, type Person } from '@/lib/types';

const RecordSheet = dynamic<RecordSheetProps>(
  () => import('@/components/records/record-sheet').then((mod) => mod.RecordSheet),
  { ssr: false },
);

const PAGE_SIZE = 20;

const isPerson = (record: AnyRecord): record is Person => 'firstName' in record;

/** useSearchParams 需要 Suspense 边界（Next 16 推荐） */
export default function PeoplePage() {
  return (
    <Suspense fallback={<PageLoading title="联系人" />}>
      <PeopleContent />
    </Suspense>
  );
}

function PeopleContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Person | null>(null);

  const recordId = searchParams.get('record');
  function openRecord(id: string | null) {
    router.replace(id ? `${pathname}?record=${id}` : pathname);
  }

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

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
    queryKey: queryKeys.people.list(page, search, sortBy, order),
    queryFn: () =>
      api<Paginated<Person>>(
        `/people${buildQuery({ page, pageSize: PAGE_SIZE, search, sortBy, order })}`,
      ),
  });

  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/people/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateEntityWrite(queryClient, queryKeys.people.all);
      setDeleteTarget(null);
      toast.success('联系人已删除');
    },
    onError: (error) => toast.error(error.message),
  });

  const columns: ColumnDef<Person, unknown>[] = [
    {
      accessorKey: 'firstName',
      header: '姓名',
      enableSorting: true,
      meta: { icon: User },
      cell: ({ row }) => (
        <div className="flex min-w-0 max-w-[16rem] items-center gap-2">
          <span
            className={`flex size-6 shrink-0 items-center justify-center rounded text-xs font-semibold ${avatarColor(row.original.id)}`}
            aria-hidden="true"
          >
            {personName(row.original).slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate font-medium" title={personName(row.original)}>
            {personName(row.original)}
          </span>
        </div>
      ),
    },
    {
      accessorKey: 'email',
      header: '邮箱',
      enableSorting: true,
      meta: { icon: Mail },
      cell: ({ row }) =>
        row.original.email ? (
          <span
            className="inline-flex max-w-[17rem] items-center rounded-full border border-border px-2 py-0.5 text-xs text-foreground/80"
            title={row.original.email}
          >
            <span className="truncate">{row.original.email}</span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      accessorKey: 'phone',
      header: '电话',
      // 电话不在服务端 sortBy 白名单里，不提供排序入口（避免点了没反应）
      enableSorting: false,
      meta: { icon: Phone },
      cell: ({ row }) =>
        row.original.phone ? (
          <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs text-foreground/80">
            {row.original.phone}
          </span>
        ) : (
          '—'
        ),
    },
    {
      accessorKey: 'jobTitle',
      header: '职位',
      enableSorting: true,
      meta: { icon: Briefcase },
      cell: ({ row }) => row.original.jobTitle ?? '—',
    },
    {
      id: 'company',
      header: '公司',
      enableSorting: false,
      meta: { icon: Building2 },
      cell: ({ row }) => row.original.company?.name ?? '—',
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({ row }) => (
        <div
          className="pointer-events-none flex justify-end gap-1 opacity-0 transition-opacity group-hover/row:pointer-events-auto group-hover/row:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            aria-label={`编辑联系人「${personName(row.original)}」`}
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
            aria-label={`删除联系人「${personName(row.original)}」`}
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
        title="联系人"
        description="管理客户方联系人"
        icon={Users}
        actions={
          <Button onClick={openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            新建联系人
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
        searchPlaceholder="搜索姓名、邮箱、职位…"
        isLoading={listQuery.isPending}
        error={listQuery.isError ? (listQuery.error as Error).message : null}
        onRetry={() => void listQuery.refetch()}
        onRowClick={(row) => openRecord(row.id)}
        entityLabel="联系人"
        onCreate={openCreate}
        createLabel="新增联系人"
        emptyLabel="还没有联系人"
        emptyHint="联系人可以挂在公司下，也可以独立存在。"
        emptyAction={
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-3.5" aria-hidden="true" />
            新建联系人
          </Button>
        }
      />

      {dialogOpen && (
        <PersonDialog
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
          targetType="person"
          targetId={recordId}
          onClose={() => openRecord(null)}
          onEdit={(record) => {
            if (!isPerson(record)) return;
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
        title={`删除联系人「${deleteTarget ? personName(deleteTarget) : ''}」？`}
        description="删除后不可恢复，该联系人的备注、任务与收藏会一并清理，时间线作为历史保留。"
        confirmLabel="删除"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}
