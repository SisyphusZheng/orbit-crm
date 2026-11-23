/** 商机输单原因（复盘用）：与 src/server/domain/lost-reasons.ts 的 LOST_REASONS 对齐。
 *  后端契约若调整需同步本文件（建议后续抽到 src/contracts 共享）。 */
export const LOST_REASONS = ['price', 'competitor', 'no_budget', 'no_decision', 'other'] as const;

export type LostReason = (typeof LOST_REASONS)[number];

export const DEFAULT_LOST_REASON: LostReason = 'other';

export const LOST_REASON_OPTIONS: ReadonlyArray<{ value: LostReason; label: string }> = [
  { value: 'price', label: '价格因素' },
  { value: 'competitor', label: '竞品胜出' },
  { value: 'no_budget', label: '预算不足' },
  { value: 'no_decision', label: '决策未通过' },
  { value: 'other', label: '其他' },
];

export function lostReasonLabel(reason: string | null | undefined): string {
  if (!reason) return '未填写';
  return LOST_REASON_OPTIONS.find((option) => option.value === reason)?.label ?? reason;
}
