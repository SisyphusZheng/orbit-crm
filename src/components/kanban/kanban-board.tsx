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
import { Building2, Calendar, Coins, Inbox, Plus, User } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { EmptyState } from '@/components/common/empty-state';
import { stageHex, stageLabel } from '@/components/records/stage-label';
import { formatAmount, formatDate } from '@/lib/format';
import { lostReasonLabel } from '@/lib/lost-reasons';
import { personName, type Opportunity, type PipelineStage } from '@/lib/types';

export interface KanbanBoardProps {
  stages: PipelineStage[];
  opportunities: Opportunity[];
  /** 拖拽换列：父层负责乐观更新 + API 回写 + 失败回滚 */
  onMove: (opportunityId: string, toStageId: string) => void;
  onCardClick: (opportunity: Opportunity) => void;
  /**
   * 列内「+ 新建」回调（父层用来打开新建商机弹窗并预选阶段）。
   * deals 页暂未接线时退化为派发 orbit:create-opportunity 事件，不伪造跳转。
   */
  onCreate?: (stageId: string) => void;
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

/** 阶段色：优先 DB 的 stage.color，缺失时用默认管道同款兜底 */
function stageColorOf(stage: PipelineStage): string {
  return stage.color?.trim() || stageHex(stage.name) || 'var(--stage-ongoing)';
}

/** 彩色阶段 pill：15% 同色底 + 同色文字，文字与前景混合一档保证两套主题都能读 */
function stagePillStyle(stage: PipelineStage): CSSProperties {
  const color = stageColorOf(stage);
  return {
    color: 'var(--foreground)',
    backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`,
  };
}

function DealCard({ opportunity, dragging }: { opportunity: Opportunity; dragging?: boolean }) {
  const days = daysInStage(opportunity.stageEnteredAt);
  const overdue = isOverdue(opportunity.expectedCloseDate);
  const initial = (opportunity.name.trim().slice(0, 1) || '?').toUpperCase();

  return (
    <div
      className={`rounded-lg border bg-card p-3 text-sm shadow-sm transition-[transform,box-shadow,border-color] duration-150 ${
        dragging
          ? 'rotate-2 shadow-xl ring-1 ring-primary/25'
          : 'hover:-translate-y-0.5 hover:shadow-md'
      }`}
    >
      {/* 行 1：首字母方块 + 商机名 */}
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted text-[11px] font-semibold text-muted-foreground"
        >
          {initial}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium" title={opportunity.name}>
          {opportunity.name}
        </span>
      </div>

      {/* 行 2：金额 */}
      <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
        <Coins className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{formatAmount(opportunity.amount)}</span>
      </div>

      {/* 行 3：预计成交日期（逾期红）；右侧保留阶段停留天数，不额外占行 */}
      <div
        className={`mt-1.5 flex items-center gap-1.5 text-xs ${
          overdue ? 'text-destructive' : 'text-muted-foreground'
        }`}
      >
        <Calendar className="size-3.5 shrink-0" aria-hidden="true" />
        {opportunity.expectedCloseDate ? (
          <span className="truncate">
            {overdue ? '已逾期 ' : ''}
            {formatDate(opportunity.expectedCloseDate)}
          </span>
        ) : (
          <span className="truncate text-muted-foreground-weak">未填预计成交</span>
        )}
        {days !== null ? (
          <span className="ml-auto shrink-0 text-[11px] text-muted-foreground-weak tabular-nums">
            停留 {days} 天
          </span>
        ) : null}
      </div>

      {/* 行 4：公司 */}
      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
        {opportunity.company ? (
          <span className="truncate" title={opportunity.company.name}>
            {opportunity.company.name}
          </span>
        ) : (
          <span className="truncate text-muted-foreground-weak">未关联公司</span>
        )}
      </div>

      {/* 行 5：联系人 */}
      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <User className="size-3.5 shrink-0" aria-hidden="true" />
        {opportunity.contact ? (
          <span className="truncate">{personName(opportunity.contact)}</span>
        ) : (
          <span className="truncate text-muted-foreground-weak">未指定联系人</span>
        )}
      </div>

      {opportunity.lostReason ? (
        <div className="mt-1.5 truncate text-xs text-destructive/80">
          输单原因：{lostReasonLabel(opportunity.lostReason)}
        </div>
      ) : null}
    </div>
  );
}

function StageColumn({
  stage,
  opportunities,
  onCardClick,
  onCreate,
}: {
  stage: PipelineStage;
  opportunities: Opportunity[];
  onCardClick: (opportunity: Opportunity) => void;
  onCreate: (stageId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const total = opportunities.reduce((sum, item) => sum + (item.amount ?? 0), 0);

  return (
    <div
      ref={setNodeRef}
      role="group"
      aria-label={stageLabel(stage.name)}
      className={`flex min-h-[280px] w-[17rem] shrink-0 flex-col rounded-xl border bg-muted/55 p-3 transition-colors ${
        isOver ? 'bg-accent/40 ring-1 ring-primary/30' : ''
      }`}
    >
      {/* 列头：阶段 pill + 金额总额，下留 12px */}
      <div className="flex items-center gap-2 pb-3">
        <span
          className="inline-flex h-6 items-center rounded-full px-2 text-xs font-medium"
          style={stagePillStyle(stage)}
        >
          {stageLabel(stage.name)}
        </span>
        <span className="truncate text-xs font-medium tabular-nums text-muted-foreground">
          {formatAmount(total)}
        </span>
      </div>

      <div className="space-y-2">
        {opportunities.map((opportunity) => (
          <DraggableCard key={opportunity.id} opportunity={opportunity} onCardClick={onCardClick} />
        ))}
        {opportunities.length === 0 ? (
          <EmptyState
            size="compact"
            icon={Inbox}
            title="暂无商机"
            hint="拖动卡片到此阶段"
            className="rounded-lg border border-dashed border-border/70 bg-muted/10"
          />
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => onCreate(stage.id)}
        className="mt-1 flex h-9 w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Plus className="size-3.5" aria-hidden="true" />
        新建
      </button>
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
      title="回车查看详情，可拖动卡片换列"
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
export function KanbanBoard({ stages, opportunities, onMove, onCardClick, onCreate }: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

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

  function handleCreate(stageId: string) {
    if (onCreate) {
      onCreate(stageId);
      return;
    }
    // deals 页目前只读：先派发一个稳定的集成事件，页面接上 onCreate 后即生效。
    window.dispatchEvent(new CustomEvent('orbit:create-opportunity', { detail: { stageId } }));
  }

  const activeOpportunity = opportunities.find((item) => item.id === activeId);

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex items-center justify-between gap-2 pb-2">
        <p className="text-xs text-muted-foreground">
          共 {stages.length} 个阶段 · {opportunities.length} 个商机
        </p>
        <p className="text-xs text-muted-foreground-weak">拖动卡片流转阶段 · 左右滚动查看全部列</p>
      </div>
      <div className="relative">
        <div className="flex gap-4 overflow-x-auto pb-2">
          {stages.map((stage) => (
            <StageColumn
              key={stage.id}
              stage={stage}
              opportunities={opportunities.filter((item) => item.stageId === stage.id)}
              onCardClick={onCardClick}
              onCreate={handleCreate}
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
          <div className="w-[17rem]">
            <DealCard opportunity={activeOpportunity} dragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
