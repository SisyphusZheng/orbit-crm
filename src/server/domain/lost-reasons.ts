/**
 * 商机输单原因（复盘用）：文本枚举，DB 层是 text，应用层收敛取值。
 * 单独成文件是为了让 `api/schemas.ts`（会被客户端组件 import）与实体都能复用，
 * 且不把 typeorm 依赖带进前端 bundle。
 */
export const LOST_REASONS = ['price', 'competitor', 'no_budget', 'no_decision', 'other'] as const;

export type LostReason = (typeof LOST_REASONS)[number];

export const DEFAULT_LOST_REASON: LostReason = 'other';
