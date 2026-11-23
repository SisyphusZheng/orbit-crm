'use client';

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { differenceInCalendarDays } from 'date-fns';
import { CalendarClock, GripVertical } from 'lucide-react';
import { useState } from 'react';
import { StageChip } from '@/components/records/stage-chip';
import { formatAmount, formatDate } from '@/lib/format';
import { lostReasonLabel } from '@/lib/lost-reasons';
import { personName, type Opportunity, type PipelineStage } from '@/lib/types';

export interface KanbanBoardProps {
  stages: PipelineStage[];
  opportunities: Opportunity[];
  /** 拖拽换列：父层负责乐观更新 + API 回写 + 失败回滚 */
  onMove: (opportunityId: string, toStageId: string) => void;
  onCardClick: (opportunity: Opportunity) => void;
}

/** 阶段停留天数（后端提供 stageEnteredAt 契约；缺失时返回 null，不猜测） */
function daysInStage(stageEnteredAt: string | null): number | null {
  if (!stageEnteredAt) return null;
  const entered = new Date(stageEnteredAt);
  if (Number.isNaN(entered.getTime())) return null;
  return Math.max(0, differenceInCalendarDays(new Date(), entered));
}

/** 预计成交日是否已逾期（纯日期列，按日历日比较） */
function isOverdue(expectedCloseDate: string | null): boolean {
  if (!expectedCloseDate) return false;
  const due = new Date(`${expectedCloseDate}T00:00:00`);
  if (Number.isNaN(due.getTime())) return false;
  return differenceInCalendarDays(new Date(), due) > 0;
}

function DealCard({ opportunity, dragging }: { opportunity: Opportunity; dragging?: boolean }) {
  const days = daysInStage(opportunity.stageEnteredAt);
  const overdue = isOverdue(opportunity.expectedCloseDate);

  return (
    <div
      className={`rounded-lg border bg-card p-2.5 text-sm shadow-sm transition-shadow ${
        dragging ? 'shadow-lg ring-2 ring-primary/30' : 'hover:shadow-md'
      }`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <span className="font-medium leading-snug">{opportunity.name}</span>
        <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground-weak" aria-hidden="true" />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-muted-foreground">{opportunity.company?.name ?? '无归属公司'}</span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{formatAmount(opportunity.amount)}</span>
      </div>
      {opportunity.contact && (
        <div className="mt-1 truncate text-xs text-muted-foreground">
          联系人：{personName(opportunity.contact)}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-[12px] text-muted-foreground">
        {opportunity.expectedCloseDate ? (
          <span className={overdue ? 'flex items-center gap-1 text-destructive' : 'flex items-center gap-1'}>
            <CalendarClock className="size-3" aria-hidden="true" />
            {overdue ? '已逾期 ' : '预计 '}
            {formatDate(opportunity.expectedCloseDate)}
          </span>
        ) : (
          <span className="text-muted-foreground-weak">未填预计成交</span>
        )}
        {days !== null && (
          <span className="ml-auto shrink-0 tabular-nums text-muted-foreground-weak">停留 {days} 天</span>
        )}
      </div>
      {opportunity.lostReason && (
        <div className="mt-1 truncate text-xs text-destructive/80">
          输单原因：{lostReasonLabel(opportunity.lostReason)}
        </div>
      )}
    </div>
  );
}

function StageColumn({
  stage,
  opportunities,
  onCardClick,
}: {
  stage: PipelineStage;
  opportunities: Opportunity[];
  onCardClick: (opportunity: Opportunity) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });

  const total = opportunities.reduce((sum, item) => sum + (item.amount ?? 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[280px] w-[17rem] min-w-[15rem] shrink-0 flex-col rounded-xl bg-muted/40 p-2 transition-colors ${
        isOver ? 'bg-accent/60 ring-1 ring-primary/40' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-1.5 py-1.5">
        <StageChip stage={stage} />
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {opportunities.length} 个 · {formatAmount(total)}
        </span>
      </div>
      <div className="flex-1 space-y-2 p-1">
        {opportunities.map((opportunity) => (
          <DraggableCard key={opportunity.id} opportunity={opportunity} onCardClick={onCardClick} />
        ))}
        {opportunities.length === 0 && (
          <div className="flex h-20 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
            拖拽商机到此阶段
          </div>
        )}
      </div>
    </div>
  );
}

function DraggableCard({
  opportunity,
  onCardClick,
}: {
  opportunity: Opportunity;
  onCardClick: (opportunity: Opportunity) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: opportunity.id,
    data: { stageId: opportunity.stageId },
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      aria-label={`商机「${opportunity.name}」，可拖动换列，回车打开详情`}
      className="relative rounded-lg select-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !isDragging) {
          event.preventDefault();
          onCardClick(opportunity);
        }
      }}
    >
      <div
        {...listeners}
        className="cursor-grab active:cursor-grabbing"
        onClick={() => !isDragging && onCardClick(opportunity)}
      >
        <DealCard opportunity={opportunity} />
      </div>
    </div>
  );
}

/** 商机看板：dnd-kit 跨列拖拽（列内不做排序，按创建时间倒序展示） */
export function KanbanBoard({ stages, opportunities, onMove, onCardClick }: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const fromStageId = (active.data.current?.stageId as string) ?? '';
    const toStageId = String(over.id);
    if (fromStageId === toStageId) return;
    onMove(String(active.id), toStageId);
  }

  const activeOpportunity = opportunities.find((item) => item.id === activeId);

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex items-center justify-between gap-2 pb-1">
        <p className="text-xs text-muted-foreground">
          共 {stages.length} 个阶段 · {opportunities.length} 个商机
        </p>
        <p className="text-xs text-muted-foreground-weak">拖动卡片流转阶段 · 左右滚动查看全部列</p>
      </div>
      <div className="relative">
        <div className="flex gap-3 overflow-x-auto pb-2">
          {stages.map((stage) => (
            <StageColumn
              key={stage.id}
              stage={stage}
              opportunities={opportunities.filter((item) => item.stageId === stage.id)}
              onCardClick={onCardClick}
            />
          ))}
        </div>
        {/* 右缘渐隐：提示还有列在视口外，而不是让卡片被硬切 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent"
        />
      </div>
      <DragOverlay>
        {activeOpportunity ? (
          <div className="w-[17rem] rotate-2">
            <DealCard opportunity={activeOpportunity} dragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
