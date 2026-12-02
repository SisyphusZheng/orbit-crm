import { StatusBadge } from '@/components/common/status-badge';
import type { PipelineStage } from '@/lib/types';
import { stageLabel } from './stage-label';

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

/** 管道阶段徽章（看板列头 / 表格 / 详情共用），阶段名统一显示中文 */
export function StageChip({ stage }: { stage: PipelineStage }) {
  return <StatusBadge variant={stageBadgeVariant(stage)} label={stageLabel(stage.name)} />;
}
