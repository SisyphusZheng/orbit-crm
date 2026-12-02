'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format, startOfDay } from 'date-fns';
import { Building2, ListTodo, Loader2, Plus, Target, Trash2, User } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DatePicker } from '@/components/common/date-picker';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { ListSkeleton } from '@/components/common/list-skeleton';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ViewSwitch } from '@/components/common/view-switch';
import { api, buildQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import type { Paginated, TargetType, Task } from '@/lib/types';

type StatusFilter = 'open' | 'done';
/** 进行中任务按本地自然日筛选 */
type DueFilter = 'all' | 'today' | 'overdue';

const DUE_FILTER_LABEL: Record<DueFilter, string> = {
  all: '全部',
  today: '今日到期',
  overdue: '逾期',
};

const TARGET_ROUTE: Record<TargetType, string> = {
  company: '/companies',
  person: '/people',
  opportunity: '/deals',
};

const TARGET_ICON: Record<TargetType, typeof Building2> = {
  company: Building2,
  person: User,
  opportunity: Target,
};

const TARGET_LABEL: Record<TargetType, string> = {
  company: '公司',
  person: '联系人',
  opportunity: '商机',
};

/** 任务表列宽：标题自适应，其余固定；行高 52px 对齐 Twenty 列表 */
const TASK_ROW_GRID = 'task-row grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_70px_122px_76px_32px]';

/** dueAt（ISO 串）→ 本地日历日 yyyy-MM-dd；无截止/非法值返回 null（date-fns 按本地时区格式化） */
function dueDayKey(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return format(date, 'yyyy-MM-dd');
}

/** 状态 pill：带状态点，进行中=蓝点，已完成=绿点 */
function StatusPill({ status }: { status: Task['status'] }) {
  const done = status === 'done';
  return (
    <span className="inline-flex h-6 w-fit items-center gap-1.5 rounded-full border border-border/60 bg-muted/40 px-2 text-xs text-muted-foreground">
      <span
        className={cn('size-1.5 shrink-0 rounded-full', done ? 'bg-stage-won' : 'bg-chart-1')}
        aria-hidden="true"
      />
      {done ? '已完成' : '进行中'}
    </span>
  );
}

/** 任务页：独立任务 + 挂载在记录上的任务（来自详情抽屉），支持状态过滤与快速新建 */
export default function TasksPage() {
  return <Suspense fallback={<PageContainer><ListSkeleton rows={4} /></PageContainer>}><TasksContent /></Suspense>;
}

function TasksContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = useState<StatusFilter>('open');
  const [dueFilter, setDueFilter] = useState<DueFilter>(params.get('due') === 'overdue' ? 'overdue' : 'all');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [page, setPage] = useState(1);
  const today = startOfDay(new Date());
  const since = today.toISOString();
  const until = addDays(today, 1).toISOString();
  const period = status === 'open' ? dueFilter : 'all';
  const dueFrom = period === 'today' ? since : undefined;
  const dueBefore = period === 'today' ? until : period === 'overdue' ? since : undefined;
  const listQuery = useQuery({
    queryKey: [...queryKeys.tasks.page(status), page, dueFrom, dueBefore],
    queryFn: () => api<Paginated<Task>>(`/tasks${buildQuery({ status, page, pageSize: 50, dueFrom, dueBefore })}`),
  });
  const queryClient = useQueryClient();
  // 任务页与记录抽屉共享 ['tasks'] 前缀：一次失效即可同步两处 + dashboard 的待办计数
  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
  }

  const createMutation = useMutation({
    mutationFn: () =>
      api('/tasks', {
        method: 'POST',
        body: JSON.stringify({ title, dueAt: dueDate || null }),
      }),
    onSuccess: () => {
      setTitle('');
      setDueDate('');
      invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (task: Task) =>
      api(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: task.status === 'open' ? 'done' : 'open' }),
      }),
    onSuccess: invalidate,
    onError: (error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null);
      invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  // 行内改期：DatePicker 选中后直接 PATCH，空串视为清除截止
  const rescheduleMutation = useMutation({
    mutationFn: ({ task, dueAt }: { task: Task; dueAt: string }) =>
      api(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ dueAt: dueAt || null }),
      }),
    onSuccess: invalidate,
    onError: (error) => toast.error(error.message),
  });

  const visibleTasks = listQuery.data?.items ?? [];
  const pageCount = Math.max(1, Math.ceil((listQuery.data?.total ?? 0) / 50));
  const todayKey = format(today, 'yyyy-MM-dd');
  const dayOf = (task: Task) => dueDayKey(task.dueAt);

  // 空态文案：区分「真没任务」与「当前筛选无匹配」，语气统一为「暂无…」
  const emptyCopy =
    page > 1
      ? { title: '本页已清空', hint: '返回上一页查看任务。' }
      : status === 'done'
      ? { title: '暂无已完成的任务', hint: '完成任务后会出现在这里，方便复盘跟进节奏。' }
      : dueFilter === 'today'
        ? { title: '今日暂无到期任务', hint: '切回「全部」查看所有进行中的任务。' }
        : dueFilter === 'overdue'
          ? { title: '暂无逾期任务', hint: '节奏不错，切回「全部」继续查看。' }
          : { title: '暂无进行中的任务', hint: '在记录详情里也能给具体公司/联系人/商机挂任务。' };

  return (
    <PageContainer>
      <PageHeader title="任务" description="跟进待办事项" />

      <div className="space-y-5">
        <div className="task-composer flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
          <Input
            className="min-w-40 flex-1"
            maxLength={160}
            ref={inputRef}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="新建任务，回车提交…"
            aria-label="新任务标题"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && title.trim()) createMutation.mutate();
            }}
          />
          <DatePicker
            value={dueDate}
            onChange={setDueDate}
            ariaLabel="任务截止日期"
            placeholder="截止日"
            className="w-36 shrink-0"
          />
          <Button
            aria-label="新建任务"
            disabled={!title.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        <ViewSwitch label="任务状态" value={status} options={[{ value: 'open', label: '进行中' }, { value: 'done', label: '已完成' }] as const} onChange={(next) => { setPage(1); setStatus(next); }} />

        {/* 进行中任务先按到期范围筛选，再分页 */}
        {status === 'open' && (
          <div className="flex items-center gap-1.5" role="group" aria-label="按到期时间筛选">
            {(['all', 'today', 'overdue'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={dueFilter === key}
                onClick={() => { setPage(1); setDueFilter(key); }}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  dueFilter === key
                    ? 'border-primary/40 bg-primary/10 font-medium text-primary'
                    : 'border-border text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )}
              >
                {DUE_FILTER_LABEL[key]}
              </button>
            ))}
          </div>
        )}

        <div>
          {listQuery.isPending && <ListSkeleton rows={4} withLeading lines={2} />}
          {listQuery.isError && (
            <ErrorState
              title="任务加载失败"
              message={listQuery.error.message}
              onRetry={() => void listQuery.refetch()}
              retrying={listQuery.isFetching}
            />
          )}
          {listQuery.isSuccess && visibleTasks.length === 0 && (
            <div className="rounded-xl border">
              <EmptyState
                icon={ListTodo}
                title={emptyCopy.title}
                hint={emptyCopy.hint}
                action={
                  status === 'open' && dueFilter === 'all' ? (
                    <Button size="sm" variant="outline" onClick={() => inputRef.current?.focus()}>
                      <Plus className="size-3.5" aria-hidden="true" />
                      新建任务
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
          {visibleTasks.length > 0 && (
            <div className="overflow-hidden rounded-xl border bg-card">
              <div
                className={cn(
                  TASK_ROW_GRID,
                  'max-sm:hidden h-9 border-b bg-muted/20 px-3 text-xs text-muted-foreground',
                )}
              >
                <span className="pl-7">任务</span>
                <span>状态</span>
                <span>截止日期</span>
                <span>关联</span>
                <span className="sr-only">操作</span>
              </div>
              {visibleTasks.map((task) => {
                const TargetIcon = task.targetType ? TARGET_ICON[task.targetType] : null;
                const day = dayOf(task);
                const overdue = status === 'open' && day !== null && day < todayKey;
                const dueToday = status === 'open' && day === todayKey;
                return (
                  <div
                    key={task.id}
                    className={cn(
                      TASK_ROW_GRID,
                      'group border-b last:border-0 sm:min-h-14 px-3 transition-colors hover:bg-accent/40',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Checkbox
                        checked={task.status === 'done'}
                        disabled={toggleMutation.isPending}
                        onCheckedChange={() => toggleMutation.mutate(task)}
                        aria-label={
                          task.status === 'done'
                            ? `标记任务「${task.title}」为未完成`
                            : `完成任务「${task.title}」`
                        }
                      />
                      <p
                        className={cn(
                          'truncate text-sm',
                          task.status === 'done'
                            ? 'text-muted-foreground line-through'
                            : 'font-medium',
                        )}
                        title={task.title}
                      >
                        {task.title}
                      </p>
                    </div>
                    <div className="min-w-0">
                      {overdue || dueToday ? (
                        <span className={cn('text-xs font-medium', overdue ? 'text-destructive' : 'text-primary')}>{overdue ? '已逾期' : '今日到期'}</span>
                      ) : <StatusPill status={task.status} />}
                    </div>
                    <div className="min-w-0">
                      {status === 'open' ? (
                        // 行内改期：点开日历选新日期即 PATCH /api/tasks/:id
                        <DatePicker
                          value={day ?? ''}
                          onChange={(next) => rescheduleMutation.mutate({ task, dueAt: next })}
                          ariaLabel={`修改任务「${task.title}」的截止日期`}
                          placeholder="设置截止日"
                          clearable
                          hideActionHint
                          disabled={
                            rescheduleMutation.isPending &&
                            rescheduleMutation.variables?.task.id === task.id
                          }
                          className={cn(
                            'h-7 w-fit max-w-full gap-1 rounded-md border-transparent bg-transparent px-1.5 text-xs shadow-none hover:bg-accent/60',
                            overdue && 'text-destructive',
                            dueToday && 'text-primary',
                          )}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {task.dueAt ? formatDate(task.dueAt) : '—'}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      {task.targetType && task.targetId && TargetIcon ? (
                        <button
                          type="button"
                          className="flex max-w-full cursor-pointer items-center gap-1 truncate text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                          title="查看关联记录"
                          onClick={() =>
                            router.push(`${TARGET_ROUTE[task.targetType!]}?record=${task.targetId}`)
                          }
                        >
                          <TargetIcon className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{TARGET_LABEL[task.targetType]}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground-weak">—</span>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100 max-sm:opacity-100"
                      aria-label={`删除任务「${task.title}」`}
                      onClick={() => setDeleteTarget(task)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {listQuery.isSuccess && (pageCount > 1 || page > 1) && (
        <nav aria-label="任务分页" className="flex items-center justify-end gap-3 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(Math.max(1, Math.min(page - 1, pageCount)))}>上一页</Button>
          <span>第 {page} 页 · 共 {listQuery.data.total} 条</span>
          <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>下一页</Button>
        </nav>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`删除任务「${deleteTarget?.title ?? ''}」？`}
        description="删除后不可恢复，关联记录的时间线会保留历史。"
        confirmLabel="删除"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}
