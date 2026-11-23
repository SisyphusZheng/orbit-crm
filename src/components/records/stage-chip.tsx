import { Badge } from '@/components/ui/badge';
import type { PipelineStage } from '@/lib/types';

type StageBadgeVariant = 'stageOngoing' | 'stageWon' | 'stageLost';

/**
 * 阶段 → 语义变体：只保留三态（进行中 / 赢单 / 输单）。
 * 颜色来自 globals.css 的 --stage-* token（亮暗各一套），
 * 不再读取 DB 里每个阶段自带的十六进制色（7 个高饱和色会互相打架）。
 */
export function stageBadgeVariant(
  stage: Pick<PipelineStage, 'isWon' | 'isLost'>,
): StageBadgeVariant {
  if (stage.isWon) return 'stageWon';
  if (stage.isLost) return 'stageLost';
  return 'stageOngoing';
}

/** 管道阶段徽章（看板列头 / 表格 / 详情共用） */
export function StageChip({ stage }: { stage: PipelineStage }) {
  return <Badge variant={stageBadgeVariant(stage)}>{stage.name}</Badge>;
}
