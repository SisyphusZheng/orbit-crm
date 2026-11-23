'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ListTodo, Loader2, Plus, Target, Trash2, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, buildQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import type { Paginated, TargetType, Task } from '@/lib/types';

type StatusFilter = 'open' | 'done';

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

/** 任务页：独立任务 + 挂载在记录上的任务（来自详情抽屉），支持状态过滤与快速新建 */
export default function TasksPage() {
  const router = useRouter();
  const [status, setStatus] = useState<StatusFilter>('open');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const listQuery = useQuery({
    queryKey: queryKeys.tasks.page(status),
    queryFn: () => api<Paginated<Task>>(`/tasks${buildQuery({ status, pageSize: 50 })}`),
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

  const tasks = listQuery.data?.items ?? [];

  return (
    <PageContainer>
      <PageHeader title="任务" description="跟进待办事项" />

      {/* 左侧保持 PageContainer 的统一左基线，内部限宽到 3xl 让任务行不至于拉伸过长 */}
      <div className="max-w-3xl space-y-5">
        <div className="flex items-center gap-2">
          <Input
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

        <Tabs value={status} onValueChange={(value) => setStatus(value as StatusFilter)}>
          <TabsList>
            <TabsTrigger value="open">进行中</TabsTrigger>
            <TabsTrigger value="done">已完成</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="space-y-2">
          {listQuery.isPending && <ListSkeleton rows={4} withLeading lines={2} />}
          {listQuery.isError && (
            <ErrorState
              title="任务加载失败"
              message={listQuery.error.message}
              onRetry={() => void listQuery.refetch()}
              retrying={listQuery.isFetching}
            />
          )}
          {listQuery.isSuccess && tasks.length === 0 && (
            <div className="rounded-lg border">
              <EmptyState
                icon={ListTodo}
                title={status === 'open' ? '没有进行中的任务' : '还没有已完成的任务'}
                hint={
                  status === 'open'
                    ? '在记录详情里也能给具体公司/联系人/商机挂任务。'
                    : '完成任务后会出现在这里，方便复盘跟进节奏。'
                }
                action={
                  status === 'open' ? (
                    <Button size="sm" variant="outline" onClick={() => inputRef.current?.focus()}>
                      <Plus className="size-3.5" aria-hidden="true" />
                      新建任务
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
          {tasks.map((task) => {
            const TargetIcon = task.targetType ? TARGET_ICON[task.targetType] : null;
            return (
              <div key={task.id} className="flex items-center gap-2.5 rounded-lg border p-3">
                <Checkbox
                  checked={task.status === 'done'}
                  disabled={toggleMutation.isPending}
                  onCheckedChange={() => toggleMutation.mutate(task)}
                  aria-label={
                    task.status === 'done' ? `标记任务「${task.title}」为未完成` : `完成任务「${task.title}」`
                  }
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium ${
                      task.status === 'done' ? 'text-muted-foreground line-through' : ''
                    }`}
                  >
                    {task.title}
                  </p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    {task.dueAt && <span>截止 {formatDate(task.dueAt)}</span>}
                    {task.targetType && task.targetId && TargetIcon && (
                      <button
                        type="button"
                        className="flex items-center gap-1 text-primary hover:underline"
                        onClick={() =>
                          router.push(`${TARGET_ROUTE[task.targetType!]}?record=${task.targetId}`)
                        }
                      >
                        <TargetIcon className="size-3" aria-hidden="true" />
                        查看关联记录
                      </button>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={`删除任务「${task.title}」`}
                  onClick={() => setDeleteTarget(task)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            );
          })}
        </div>
      </div>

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
