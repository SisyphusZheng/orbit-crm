import type { QueryClient } from '@tanstack/react-query';
import type { TargetType } from './types';

/**
 * 全站 Query Key 注册表。
 *
 * 约定：任何 `useQuery` / `invalidateQueries` 都只从本文件取 key，禁止在页面里手写字符串
 * （集中失效范围，避免散落字符串导致缓存失效遗漏）。
 * 失效一律使用前缀：`invalidateQueries({ queryKey: queryKeys.deals.all })` 会命中所有以
 * ['deals'] 开头的列表/看板/表格查询。
 */
export const queryKeys = {
  me: ['me'] as const,
  favorites: ['favorites'] as const,
  dashboard: ['dashboard'] as const,
  pipelineStages: ['pipeline-stages'] as const,
  commandSearch: (query: string) => ['command-search', query] as const,

  companies: {
    all: ['companies'] as const,
    list: (page: number, search: string, sortBy?: string, order?: 'asc' | 'desc') =>
      ['companies', page, search, sortBy ?? null, order ?? null] as const,
    select: ['companies', 'all-for-select'] as const,
    contractOptions: (page: number, search: string) => ['companies', 'contract-options', page, search] as const,
  },
  people: {
    all: ['people'] as const,
    list: (page: number, search: string, sortBy?: string, order?: 'asc' | 'desc') =>
      ['people', page, search, sortBy ?? null, order ?? null] as const,
    select: ['people', 'all-for-select'] as const,
  },
  deals: {
    all: ['deals'] as const,
    companyOptions: (companyId: string | undefined, page: number, search: string) =>
      ['deals', 'contract-options', companyId ?? null, page, search] as const,
    kanban: ['deals', 'kanban'] as const,
    table: (page: number, search: string, sortBy?: string, order?: 'asc' | 'desc') =>
      ['deals', 'table', page, search, sortBy ?? null, order ?? null] as const,
  },
  contracts: {
    all: ['contracts'] as const,
    list: (page: number, search: string, sortBy?: string, order?: 'asc' | 'desc') =>
      ['contracts', 'list', page, search, sortBy ?? null, order ?? null] as const,
    detail: (id: string) => ['contracts', 'detail', id] as const,
  },
  tasks: {
    all: ['tasks'] as const,
    page: (status: 'open' | 'done') => ['tasks', 'page', status] as const,
    /** 记录详情抽屉里的任务，key 与任务页区分但同属 ['tasks'] 前缀 */
    ofRecord: (targetType: TargetType, targetId: string) => ['tasks', targetType, targetId] as const,
  },
  record: {
    /** 记录详情缓存前缀：编辑保存后失效所有记录详情 */
    all: ['record'] as const,
    detail: (targetType: TargetType, targetId: string) => ['record', targetType, targetId] as const,
    notes: (targetType: TargetType, targetId: string) => ['notes', targetType, targetId] as const,
    emails: (targetType: TargetType, targetId: string) => ['emails', targetType, targetId] as const,
    activities: (targetType: TargetType, targetId: string) => ['activities', targetType, targetId] as const,
  },
} as const;

/** 实体列表 key：删除记录后按 targetType 失效对应列表 */
export const entityListKey = {
  company: queryKeys.companies.all,
  person: queryKeys.people.all,
  opportunity: queryKeys.deals.all,
} as const;

/** 记录详情一处变更 → 失效详情/备注/任务/邮件/时间线 */
export function invalidateRecord(qc: QueryClient, targetType: TargetType, targetId: string) {
  void qc.invalidateQueries({ queryKey: queryKeys.record.detail(targetType, targetId) });
  void qc.invalidateQueries({ queryKey: queryKeys.record.notes(targetType, targetId) });
  void qc.invalidateQueries({ queryKey: queryKeys.record.emails(targetType, targetId) });
  void qc.invalidateQueries({ queryKey: queryKeys.record.activities(targetType, targetId) });
  // 任务抽屉与任务页同前缀，统一失效，避免“抽屉加了任务但任务页不刷新”
  void qc.invalidateQueries({ queryKey: queryKeys.tasks.ofRecord(targetType, targetId) });
  void qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
  void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
}

/** 实体写操作（新建/编辑/删除）后：列表 + 详情 + 侧栏收藏 + dashboard 一次失效 */
export function invalidateEntityWrite(
  qc: QueryClient,
  listKey: readonly unknown[],
  options: { favorites?: boolean } = {},
) {
  void qc.invalidateQueries({ queryKey: listKey });
  void qc.invalidateQueries({ queryKey: queryKeys.record.all });
  void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
  if (options.favorites !== false) {
    void qc.invalidateQueries({ queryKey: queryKeys.favorites });
  }
}
