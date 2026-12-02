'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListTodo } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/common/date-picker';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { api, buildQuery } from '@/lib/api-client';
import { invalidateRecord, queryKeys } from '@/lib/query-keys';
import type { TargetType, Task } from '@/lib/types';
import { RecordSection } from './record-section';

export function RecordTasks({ targetType, targetId }: { targetType: TargetType; targetId: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [dueDate, setDueDate] = useState('');

  const tasksQuery = useQuery({
    queryKey: queryKeys.tasks.ofRecord(targetType, targetId),
    queryFn: () => api<{ items: Task[]; businessDate: string }>(`/tasks${buildQuery({ targetType, targetId, pageSize: 50 })}`),
    refetchOnWindowFocus: true,
  });

  const addTaskMutation = useMutation({
    mutationFn: (title: string) =>
      api('/tasks', {
        method: 'POST',
        body: JSON.stringify({ title, targetType, targetId, dueAt: dueDate || null }),
      }),
    onSuccess: () => {
      setDraft('');
      setDueDate('');
      // 注意：同时失效 ['tasks'] 前缀，任务页列表同步刷新
      invalidateRecord(queryClient, targetType, targetId);
    },
    onError: (error) => toast.error(error.message),
  });

  const toggleTaskMutation = useMutation({
    mutationFn: (task: Task) =>
      api(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: task.status === 'open' ? 'done' : 'open' }),
      }),
    onSuccess: () => invalidateRecord(queryClient, targetType, targetId),
    onError: (error) => toast.error(error.message),
  });

  function submit() {
    if (draft.trim()) addTaskMutation.mutate(draft.trim());
  }

  return (
    <RecordSection title="任务" count={tasksQuery.data?.items.length}>
      <div className="space-y-1.5">
        {tasksQuery.data?.items.map((task) => (
          <div key={task.id} className="flex items-center gap-2 rounded-lg border p-2">
            <Checkbox
              checked={task.status === 'done'}
              disabled={toggleTaskMutation.isPending}
              onCheckedChange={() => toggleTaskMutation.mutate(task)}
              aria-label={task.status === 'done' ? '标记为未完成' : '标记为已完成'}
            />
            <span
              className={`flex-1 text-sm ${task.status === 'done' ? 'text-muted-foreground line-through' : ''}`}
            >
              {task.title}
            </span>
            {task.dueDate && (
              <span className="text-xs text-muted-foreground">截止 {task.dueDate}</span>
            )}
          </div>
        ))}
        {tasksQuery.data?.items.length === 0 ? (
          <EmptyState
            size="compact"
            icon={ListTodo}
            title="暂无任务"
            hint="给这条记录挂个跟进任务，到期会出现在任务页。"
            className="rounded-lg border border-dashed border-border/70"
          />
        ) : null}
        {tasksQuery.isError && (
          <ErrorState
            title="任务加载失败"
            message={tasksQuery.error.message}
            onRetry={() => void tasksQuery.refetch()}
            retrying={tasksQuery.isFetching}
            className="py-4"
          />
        )}
      </div>
      <div className="mt-2 flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="添加任务…"
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit();
          }}
        />
        <DatePicker
          value={dueDate}
          onChange={setDueDate}
          ariaLabel="任务截止日期"
          placeholder="截止日"
          today={tasksQuery.data?.businessDate ?? null}
          className="w-32"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!draft.trim() || addTaskMutation.isPending}
          onClick={submit}
          aria-label="添加任务"
        >
          <ListTodo className="size-3.5" />
        </Button>
      </div>
    </RecordSection>
  );
}
