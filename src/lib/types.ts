/** 前端使用的 API DTO 类型（JSON 序列化后日期均为 string），与服务端实体一一对应 */
import type { LostReason } from './lost-reasons';

export type TargetType = 'company' | 'person' | 'opportunity';

export interface Company {
  id: string;
  name: string;
  domain: string | null;
  industry: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  employees: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  companyId: string | null;
  company: Company | null;
  createdAt: string;
  updatedAt: string;
}

export interface PipelineStage {
  id: string;
  name: string;
  position: number;
  isWon: boolean;
  isLost: boolean;
  color: string | null;
}

export interface Opportunity {
  id: string;
  name: string;
  amount: number | null;
  stageId: string;
  stage: PipelineStage;
  companyId: string | null;
  company: Company | null;
  contactId: string | null;
  contact: Person | null;
  owner?: { id: string; name: string | null; email: string } | null;
  sourceLead?: { id: string; title: string } | null;
  discovery?: { nextDecision: string | null; nextDecisionOn: string | null } | null;
  expectedCloseDate: string | null;
  /** 进入终态（Won/Lost）的时间；非终态为 null（见 src/server/entities/opportunity.ts） */
  closedAt: string | null;
  /** 输单原因：仅在 Lost 阶段有值 */
  lostReason: LostReason | null;
  /** 最近一次阶段流转时间 */
  stageEnteredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  targetType: TargetType;
  targetId: string;
  body: string;
  authorId: string | null;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  body: string | null;
  targetType: TargetType | null;
  targetId: string | null;
  dueAt: string | null;
  dueDate: string | null;
  status: 'open' | 'done';
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  targetType: TargetType;
  targetId: string;
  type: string;
  title: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface FavoriteItem {
  id: string;
  targetType: TargetType;
  targetId: string;
  name: string;
  subtitle: string | null;
}

export interface Email {
  id: string;
  direction: 'out' | 'in';
  fromAddr: string;
  toAddr: string;
  subject: string;
  body: string;
  isHtml: boolean;
  status: 'sent' | 'failed' | 'delivered' | 'bounced' | 'received';
  providerMessageId: string | null;
  targetType: TargetType | null;
  targetId: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PipelineBucket {
  stageId: string;
  name: string;
  color: string | null;
  count: number;
  amount: number;
}

/**
 * 阶段分布（存量快照，不是阶段转化率）：仅统计非终态阶段的当前商机数。
 * 命名刻意不用 funnel——各阶段计数不保证单调递减，叫漏斗会误导口径。
 */
export interface StageDistribution {
  stageId: string;
  name: string;
  count: number;
}

export interface LostReasonStat {
  reason: LostReason;
  count: number;
}

export interface DashboardStats {
  businessDate: string;
  timeZone: string;
  counts: {
    companies: number;
    people: number;
    openOpportunities: number;
    openTasks: number;
  };
  pipeline: PipelineBucket[];
  monthly: Array<{ month: string; count: number; amount: number }>;
  topOpen: Array<
    Pick<Opportunity, 'id' | 'name' | 'amount' | 'expectedCloseDate'> & {
      company: Pick<Company, 'id' | 'name'> | null;
      stage: PipelineStage;
    }
  >;
  /** 复盘指标：赢单率（0–1 的小数）、阶段存量分布（仅非终态阶段）、平均阶段停留天数、平均成交周期、输单原因 Top N */
  winRate: number;
  stageDistribution: StageDistribution[];
  /** 平均阶段停留：只统计在途（非终态）商机，单位为天 */
  avgStageDays: number;
  /** 平均成交周期：已成交（Won/Lost）商机 closedAt - createdAt 的平均天数，无数据为 0 */
  avgClosedDays: number;
  lostReasons: LostReasonStat[];
  /* —— 行动指标（均按当前 workspace 过滤，服务端实现见 src/server/services/dashboard.service.ts）—— */
  /** 非终态（isWon/isLost 均为 false）商机 amount 合计；amount 为 NULL 按 0 计，无数据为 0 */
  pipelineTotalAmount: number;
  /** 本自然月赢单数：closedAt 落在工作区自然月且阶段 isWon 的商机数 */
  wonThisMonthCount: number;
  /** 本自然月赢单金额：口径同 wonThisMonthCount 的商机 amount 合计；amount 为 NULL 按 0 计，无数据为 0 */
  wonThisMonthAmount: number;
  /** 即将到期商机：非终态且 expectedCloseDate 落在 [今天, 今天 + 7 天]（含两端）；空值与已过期日期不计 */
  dueSoonOpportunities: number;
  /** 进行中任务按工作区日历日期统计。 */
  todayTasks: number;
  overdueTasks: number;
}

export interface SearchResults {
  companies: Array<{ id: string; name: string; subtitle: string | null }>;
  people: Array<{ id: string; name: string; subtitle: string | null }>;
  opportunities: Array<{ id: string; name: string; subtitle: string | null }>;
}

export function personName(person: Pick<Person, 'firstName' | 'lastName'>): string {
  const given = person.firstName.trim();
  const family = person.lastName?.trim() ?? '';
  return /^[\p{Script=Han}]+$/u.test(given + family) ? family + given : [given, family].filter(Boolean).join(' ');
}
