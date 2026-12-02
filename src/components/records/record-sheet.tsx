'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Pencil, Star, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { formatRelative } from '@/lib/format';
import { entityListKey, invalidateEntityWrite, queryKeys } from '@/lib/query-keys';
import type { Company, FavoriteItem, Opportunity, Person, TargetType } from '@/lib/types';
import { RecordEmails } from './record-emails';
import { RecordFields } from './record-fields';
import { TARGET_ICON } from './record-links';
import { RecordNotes } from './record-notes';
import { RecordRelated } from './record-related';
import { RecordSection } from './record-section';
import { RecordTasks } from './record-tasks';
import { RecordTimeline } from './record-timeline';
import { ENTITY_PATH, recordName, TARGET_LABEL, type AnyRecord } from './record-types';

export interface RecordSheetProps {
  targetType: TargetType;
  targetId: string | null;
  onClose: () => void;
  onEdit?: (record: AnyRecord) => void;
}

async function fetchDetail(targetType: TargetType, targetId: string): Promise<AnyRecord> {
  if (targetType === 'company') return api<Company>(`/companies/${targetId}`);
  if (targetType === 'person') return api<Person>(`/people/${targetId}`);
  return api<Opportunity>(`/opportunities/${targetId}`);
}

/** 详情抽屉外壳：只负责取详情/收藏状态、头部操作与分区装配；各数据域由子组件自持 query */
export function RecordSheet({ targetType, targetId, onClose, onEdit }: RecordSheetProps) {
  const queryClient = useQueryClient();
  const id = targetId ?? '';
  const [deleteOpen, setDeleteOpen] = useState(false);

  const detailQuery = useQuery({
    queryKey: queryKeys.record.detail(targetType, id),
    enabled: Boolean(targetId),
    queryFn: () => fetchDetail(targetType, id),
    retry: false,
  });

  const favoritesQuery = useQuery({
    queryKey: queryKeys.favorites,
    queryFn: () => api<FavoriteItem[]>('/favorites'),
    enabled: Boolean(targetId),
  });

  const detail = detailQuery.data;
  const name = recordName(detail, targetType);
  const TypeIcon = TARGET_ICON[targetType];
  const favorite = favoritesQuery.data?.find(
    (item) => item.targetType === targetType && item.targetId === targetId,
  );

  const toggleFavoriteMutation = useMutation({
    mutationFn: async () => {
      if (favorite) {
        await api(`/favorites?targetType=${targetType}&targetId=${id}`, { method: 'DELETE' });
        return false;
      }
      await api('/favorites', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId: id }),
      });
      return true;
    },
    onSuccess: (isFavorite) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.favorites });
      toast.success(isFavorite ? '已收藏' : '已取消收藏');
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api(`/${ENTITY_PATH[targetType]}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateEntityWrite(queryClient, entityListKey[targetType]);
      void queryClient.invalidateQueries({ queryKey: queryKeys.record.all });
      setDeleteOpen(false);
      toast.success('已删除');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Sheet open={Boolean(targetId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b px-4 py-3">
          <div className="group flex items-center gap-2">
            {/* 关闭在左，其次是类型图标 + 标题（Twenty 记录页的头部顺序） */}
            <Button
              variant="ghost"
              size="icon"
              className="-ml-1 size-8 shrink-0 text-muted-foreground"
              onClick={onClose}
              title="关闭"
              aria-label="关闭"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/40 text-muted-foreground"
              aria-hidden="true"
            >
              <TypeIcon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate text-[15px] leading-tight font-semibold">
                {name || (detailQuery.isError ? '加载失败' : '加载中…')}
              </SheetTitle>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {TARGET_LABEL[targetType]}
                {detail ? ` · 创建于 ${formatRelative(detail.createdAt)}` : ''}
              </p>
            </div>
            {/* 收藏 / 编辑 / 删除收进 kebab，hover 头部才显形（键盘 focus 与移动端常驻） */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground transition-opacity duration-150 max-sm:opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 sm:data-[state=open]:opacity-100"
                  aria-label="记录操作"
                  title="记录操作"
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  disabled={toggleFavoriteMutation.isPending}
                  onSelect={() => toggleFavoriteMutation.mutate()}
                >
                  <Star className={favorite ? 'fill-amber-400 text-amber-400' : ''} aria-hidden="true" />
                  {favorite ? '取消收藏' : '收藏'}
                </DropdownMenuItem>
                {onEdit && detail ? (
                  <DropdownMenuItem onSelect={() => onEdit(detail)}>
                    <Pencil aria-hidden="true" />
                    编辑
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={deleteMutation.isPending}
                  onSelect={() => setDeleteOpen(true)}
                >
                  <Trash2 aria-hidden="true" />
                  删除
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </SheetHeader>

        {detailQuery.isError ? (
          <ErrorState
            title="记录加载失败"
            message={detailQuery.error.message}
            onRetry={() => void detailQuery.refetch()}
            retrying={detailQuery.isFetching}
            className="flex-1"
          />
        ) : (
          // min-h-0：flex 子项默认 min-height:auto 会撑破容器导致内容溢出且无法滚动
          <ScrollArea className="min-h-0 flex-1">
            <div key={id} className="space-y-5 p-5">
              <RecordFields detail={detail} targetType={targetType} />
              {/* 关联区块紧跟字段区：公司/联系人 ↔ 商机的链条就地可走 */}
              <RecordRelated detail={detail} targetType={targetType} />
              {targetType === 'opportunity' && detail && (
                <Button asChild variant="outline" size="sm"><Link href={`/deals/${id}/suggestions`}>纪要建议</Link></Button>
              )}
              {targetType === 'company' && detail && (
                <RecordSection title="合同与续约">
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm"><Link href={`/contracts?companyId=${id}`}>相关合同</Link></Button>
                    <Button asChild variant="outline" size="sm"><Link href={`/companies/${id}/commercial`}>续约与扩容</Link></Button>
                  </div>
                </RecordSection>
              )}
              {targetId ? (
                <>
                  <RecordNotes targetType={targetType} targetId={targetId} />
                  <RecordTasks targetType={targetType} targetId={targetId} />
                  <RecordEmails
                    targetType={targetType}
                    targetId={targetId}
                    defaultTo={
                      targetType === 'person' ? ((detail as Person | undefined)?.email ?? null) : null
                    }
                  />
                  <RecordTimeline targetType={targetType} targetId={targetId} />
                </>
              ) : null}
            </div>
          </ScrollArea>
        )}
      </SheetContent>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open) setDeleteOpen(false);
        }}
        title={`删除「${name || '该记录'}」？`}
        description={`删除${TARGET_LABEL[targetType]}后不可恢复，其备注、任务与收藏会一并清理，时间线作为历史保留。`}
        confirmLabel="删除"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />
    </Sheet>
  );
}
