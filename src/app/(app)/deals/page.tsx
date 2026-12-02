'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import {
  Building2,
  CalendarDays,
  CircleDollarSign,
  GitBranch,
  Plus,
  Target,
  User,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { DataTable } from '@/components/data-table/data-table';
import { OpportunityDialog } from '@/components/entities/opportunity-dialog';
import type { KanbanBoardProps } from '@/components/kanban/kanban-board';
import { LostReasonDialog } from '@/components/kanban/lost-reason-dialog';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { StageChip } from '@/components/records/stage-chip';
import { Button } from '@/components/ui/button';
import { ViewSwitch } from '@/components/common/view-switch';
import { api, buildQuery } from '@/lib/api-client';
import { formatAmount, formatDate } from '@/lib/format';
import { invalidateEntityWrite, queryKeys } from '@/lib/query-keys';
import type { LostReason } from '@/lib/lost-reasons';
import { personName, type Opportunity, type Paginated, type PipelineStage } from '@/lib/types';
import type { AnyRecord } from '@/components/records/record-types';
import type { RecordSheetProps } from '@/components/records/record-sheet';

// 首屏不加载看板/详情抽屉的代码：/deals 首载因此少了 dnd-kit（~17KB gzip）与抽屉依赖
const KanbanBoard = dynamic<KanbanBoardProps>(
  () => import('@/components/kanban/kanban-board').then((mod) => mod.KanbanBoard),
  { ssr: false, loading: () => <BoardSkeleton /> },
);
const RecordSheet = dynamic<RecordSheetProps>(
  () => import('@/components/records/record-sheet').then((mod) => mod.RecordSheet),
  { ssr: false },
);

type ViewMode = 'kanban' | 'table';

interface PendingLostMove {
  opportunityId: string;
  stageId: string;
  opportunityName: string;
  stageName: string;
}

const isOpportunity = (record: AnyRecord): record is Opportunity => 'stage' in record;

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="w-[17rem] min-w-[15rem] shrink-0 space-y-2 rounded-xl bg-muted/40 p-2">
          <div className="h-5 w-24 animate-pulse rounded bg-muted" />
          <div className="h-16 animate-pulse rounded-lg bg-muted" />
          <div className="h-16 animate-pulse rounded-lg bg-muted" />
        </div>
      ))}
    </div>
  );
}

/** useSearchParams 需要 Suspense 边界（Next 16 推荐），否则整页树会退化为纯客户端渲染 */
export default function DealsPage() {
  return (
    <Suspense fallback={<PageLoading title="商机" />}>
      <DealsContent />
    </Suspense>
  );
}

function DealsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [view, setView] = useState<ViewMode>('kanban');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Opportunity | null>(null);
  const [createStageId, setCreateStageId] = useState<string | null>(null);
  const [lostMove, setLostMove] = useState<PendingLostMove | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Opportunity | null>(null);

  const recordId = searchParams.get('record');
  function openRecord(id: string | null) {
    router.replace(id ? `${pathname}?record=${id}` : pathname);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const queryClient = useQueryClient();

  const stagesQuery = useQuery({
    queryKey: queryKeys.pipelineStages,
    queryFn: () => api<PipelineStage[]>('/pipeline-stages'),
  });

  // 看板：一次取 200 条（P2 可改无限滚动）；表格：独立的服务端分页查询
  const kanbanQuery = useQuery({
    queryKey: queryKeys.deals.kanban,
    enabled: view === 'kanban',
    queryFn: () =>
      api<Paginated<Opportunity>>(
        `/opportunities${buildQuery({ pageSize: 200, sortBy: 'createdAt', order: 'desc' })}`,
      ),
  });
  const kanbanData = kanbanQuery.data;

  const sortBy = sorting[0]?.id;
  const order = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;
  const tableQuery = useQuery({
    queryKey: queryKeys.deals.table(page, search, sortBy, order),
    enabled: view === 'table',
    queryFn: () =>
      api<Paginated<Opportunity>>(
        `/opportunities${buildQuery({ page, pageSize: 20, search, sortBy, order })}`,
      ),
  });

  // 看板拖拽：乐观更新（立即换列）→ API 回写 → 失败时重置回服务端数据
  const moveMutation = useMutation({
    mutationFn: ({
      opportunityId,
      stageId,
      lostReason,
    }: {
      opportunityId: string;
      stageId: string;
      lostReason?: LostReason;
    }) =>
      api(`/opportunities/${opportunityId}/move`, {
        method: 'PATCH',
        // lostReason 是枚举且可选：非 Lost 阶段不传（后端 z.enum 不接受 null）
        body: JSON.stringify({ stageId, ...(lostReason ? { lostReason } : {}) }),
      }),
    onMutate: async ({ opportunityId, stageId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.deals.kanban });
      const previous = queryClient.getQueryData<Paginated<Opportunity>>(queryKeys.deals.kanban);
      if (previous) {
        const stages = stagesQuery.data ?? [];
        const toStage = stages.find((stage) => stage.id === stageId);
        queryClient.setQueryData<Paginated<Opportunity>>(queryKeys.deals.kanban, {
          ...previous,
          items: previous.items.map((item) =>
            item.id === opportunityId && toStage ? { ...item, stageId, stage: toStage } : item,
          ),
        });
      }
      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.deals.kanban, context.previous);
      }
      toast.error(error instanceof Error ? error.message : '移动失败');
    },
    onSettled: () => {
      // 看板 + 表格 + 记录详情（阶段徽章）+ dashboard（管道金额/赢单率）一起失效
      void queryClient.invalidateQueries({ queryKey: queryKeys.deals.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.record.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/opportunities/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateEntityWrite(queryClient, queryKeys.deals.all);
      setDeleteTarget(null);
      toast.success('商机已删除');
    },
    onError: (error) => toast.error(error.message),
  });

  function requestMove(opportunityId: string, stageId: string) {
    const stage = stagesQuery.data?.find((item) => item.id === stageId);
    const opportunity = kanbanQuery.data?.items.find((item) => item.id === opportunityId);
    if (stage?.isLost) {
      // 移入 Lost：先问可选输单原因（取消则不移动，未产生乐观更新）
      setLostMove({
        opportunityId,
        stageId,
        opportunityName: opportunity?.name ?? '该商机',
        stageName: stage.name,
      });
      return;
    }
    moveMutation.mutate({ opportunityId, stageId });
  }

  function confirmLostMove(lostReason: LostReason) {
    if (!lostMove) return;
    moveMutation.mutate(
      { opportunityId: lostMove.opportunityId, stageId: lostMove.stageId, lostReason },
      { onSettled: () => setLostMove(null) },
    );
  }

  const columns: ColumnDef<Opportunity, unknown>[] = [
    {
      accessorKey: 'name',
      header: '商机',
      enableSorting: true,
      meta: { icon: Target },
      cell: ({ row }) => (
        <span className="block max-w-[18rem] truncate font-medium" title={row.original.name}>
          {row.original.name}
        </span>
      ),
    },
    {
      accessorKey: 'amount',
      header: '金额',
      enableSorting: true,
      meta: { align: 'right', icon: CircleDollarSign },
      cell: ({ row }) => formatAmount(row.original.amount),
    },
    {
      id: 'stage',
      header: '阶段',
      enableSorting: false,
      meta: { icon: GitBranch },
      cell: ({ row }) => (row.original.stage ? <StageChip stage={row.original.stage} /> : '—'),
    },
    {
      id: 'company',
      header: '公司',
      enableSorting: false,
      meta: { icon: Building2 },
      cell: ({ row }) => row.original.company?.name ?? '—',
    },
    {
      id: 'contact',
      header: '联系人',
      enableSorting: false,
      meta: { icon: User },
      cell: ({ row }) => (row.original.contact ? personName(row.original.contact) : '—'),
    },
    {
      accessorKey: 'expectedCloseDate',
      header: '预计成交',
      enableSorting: true,
      meta: { icon: CalendarDays },
      cell: ({ row }) => formatDate(row.original.expectedCloseDate),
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
            aria-label={`编辑商机「${row.original.name}」`}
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
            aria-label={`删除商机「${row.original.name}」`}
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
        title="商机"
        description="销售管道：拖拽卡片流转阶段"
        icon={Target}
        actions={
          <>
            <ViewSwitch label="商机视图" value={view} options={[{ value: 'kanban', label: '看板' }, { value: 'table', label: '表格' }] as const} onChange={setView} />
            <Button
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="size-4" />
              新建商机
            </Button>
          </>
        }
      />

      {view === 'kanban' ? (
        kanbanQuery.isPending || stagesQuery.isPending ? (
          <BoardSkeleton />
        ) : kanbanQuery.isError || stagesQuery.isError ? (
          <ErrorState
            title="看板数据加载失败"
            message={(kanbanQuery.error ?? stagesQuery.error)?.message}
            onRetry={() => {
              void kanbanQuery.refetch();
              void stagesQuery.refetch();
            }}
            retrying={kanbanQuery.isFetching || stagesQuery.isFetching}
          />
        ) : (
          <>
            {kanbanData && kanbanData.items.length < kanbanData.total && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span role="status">看板显示最新 {kanbanData.items.length} 条商机，共 {kanbanData.total} 条。</span>
                <Button variant="link" size="sm" onClick={() => setView('table')}>
                  在表格中查看全部
                </Button>
              </div>
            )}
            <KanbanBoard
              stages={stagesQuery.data ?? []}
              opportunities={kanbanData?.items ?? []}
              onMove={requestMove}
              onCardClick={(opportunity) => openRecord(opportunity.id)}
              onCreate={(stageId) => {
                setEditing(null);
                setCreateStageId(stageId);
                setDialogOpen(true);
              }}
            />
          </>
        )
      ) : (
        <DataTable
          columns={columns}
          data={tableQuery.data?.items ?? []}
          total={tableQuery.data?.total ?? 0}
          page={page}
          pageSize={20}
          sorting={sorting}
          onSortingChange={setSorting}
          onPageChange={setPage}
          search={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="搜索商机名称…"
          isLoading={tableQuery.isPending}
          error={tableQuery.isError ? (tableQuery.error as Error).message : null}
          onRetry={() => void tableQuery.refetch()}
          onRowClick={(row) => openRecord(row.id)}
          entityLabel="商机"
          onCreate={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
          createLabel="新增商机"
          emptyLabel="还没有商机"
          emptyHint="新建商机后可在看板里拖拽流转阶段。"
        />
      )}

      {dialogOpen && (
        <OpportunityDialog
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) {
              setEditing(null);
              setCreateStageId(null);
            }
          }}
          defaultValues={editing}
          defaultStageId={createStageId}
        />
      )}

      {lostMove && (
        <LostReasonDialog
          key={`${lostMove.opportunityId}:${lostMove.stageId}`}
          opportunityName={lostMove.opportunityName}
          stageName={lostMove.stageName}
          pending={moveMutation.isPending}
          onCancel={() => setLostMove(null)}
          onConfirm={confirmLostMove}
        />
      )}

      {recordId && (
        <RecordSheet
          targetType="opportunity"
          targetId={recordId}
          onClose={() => openRecord(null)}
          onEdit={(record) => {
            if (!isOpportunity(record)) return;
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
        title={`删除商机「${deleteTarget?.name ?? ''}」？`}
        description="删除后不可恢复，该商机的备注、任务与收藏会一并清理，时间线作为历史保留。"
        confirmLabel="删除"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}
