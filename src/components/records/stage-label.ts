/**
 * 管道阶段的中文显示名与阶段色。
 *
 * 数据库里阶段名仍是英文（Lead / Qualified / …），本轮不动数据，只在前端做映射：
 * - 看板列头、图表轴与 tooltip、阶段徽章统一走 stageLabel()，避免中文 UI 里混英文；
 * - 阶段色优先取 DB 的 stage.color，缺失时退回这里与默认管道一致的一组色值。
 * 自定义阶段（名称不在表里）原样返回，不做猜测。
 */
const STAGE_LABEL_ZH: Record<string, string> = {
  lead: '线索',
  qualified: '资格确认',
  meeting: '方案沟通',
  proposal: '报价提案',
  negotiation: '商务谈判',
  won: '赢单',
  lost: '输单',
};

/** 与默认管道（src/server/db/seed.ts）同色，仅作 color 缺失时的兜底 */
const STAGE_HEX: Record<string, string> = {
  lead: '#a3a3a3',
  qualified: '#f59e0b',
  meeting: '#3b82f6',
  proposal: '#8b5cf6',
  negotiation: '#ec4899',
  won: '#10b981',
  lost: '#ef4444',
};

function keyOf(name: string): string {
  return name.trim().toLowerCase();
}

/** 阶段名 → 中文名；未知阶段保持原文 */
export function stageLabel(name: string): string {
  return STAGE_LABEL_ZH[keyOf(name)] ?? name;
}

/** 阶段名 → 兜底色（#rrggbb）；未知阶段返回 null，由调用方选默认色 */
export function stageHex(name: string): string | null {
  return STAGE_HEX[keyOf(name)] ?? null;
}
