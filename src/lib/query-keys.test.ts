import { describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';
import {
  entityListKey,
  invalidateEntityWrite,
  invalidateRecord,
  queryKeys,
} from '@/lib/query-keys';

function fakeClient() {
  return { invalidateQueries: vi.fn() } as unknown as QueryClient & {
    invalidateQueries: ReturnType<typeof vi.fn>;
  };
}

describe('queryKeys 契约', () => {
  it('列表 key 以实体名为前缀，供前缀失效使用', () => {
    expect(queryKeys.companies.all).toEqual(['companies']);
    expect(queryKeys.people.all).toEqual(['people']);
    expect(queryKeys.deals.all).toEqual(['deals']);
    expect(queryKeys.deals.kanban[0]).toBe('deals');
    expect(queryKeys.deals.table(1, 'x')[0]).toBe('deals');
  });

  it('列表 key 把未指定的排序归一为 null，避免 undefined 造成缓存键抖动', () => {
    expect(queryKeys.companies.list(1, '')).toEqual(['companies', 1, '', null, null]);
    expect(queryKeys.companies.list(1, '', 'name', 'asc')).toEqual(['companies', 1, '', 'name', 'asc']);
  });

  it('分页查询与全量查询区分开', () => {
    expect(queryKeys.tasks.page('open')).toEqual(['tasks', 'page', 'open']);
    expect(queryKeys.tasks.ofRecord('person', 'id-1')).toEqual(['tasks', 'person', 'id-1']);
    expect(queryKeys.tasks.page('open')).not.toEqual(queryKeys.tasks.ofRecord('person', 'id-1'));
  });

  it('记录详情四类子资源各有独立前缀，但都携带实体与 id', () => {
    expect(queryKeys.record.detail('company', 'c1')).toEqual(['record', 'company', 'c1']);
    expect(queryKeys.record.notes('company', 'c1')).toEqual(['notes', 'company', 'c1']);
    expect(queryKeys.record.emails('company', 'c1')).toEqual(['emails', 'company', 'c1']);
    expect(queryKeys.record.activities('company', 'c1')).toEqual(['activities', 'company', 'c1']);
  });
});

describe('invalidateRecord', () => {
  it('一次失效详情/备注/邮件/时间线、任务（含任务页）与 dashboard', () => {
    const qc = fakeClient();
    invalidateRecord(qc, 'company', 'c1');
    const keys = qc.invalidateQueries.mock.calls.map((call) => call[0].queryKey);
    expect(keys).toContainEqual(['record', 'company', 'c1']);
    expect(keys).toContainEqual(['notes', 'company', 'c1']);
    expect(keys).toContainEqual(['emails', 'company', 'c1']);
    expect(keys).toContainEqual(['activities', 'company', 'c1']);
    expect(keys).toContainEqual(['tasks', 'company', 'c1']);
    expect(keys).toContainEqual(['tasks']);
    expect(keys).toContainEqual(['dashboard']);
  });
});

describe('invalidateEntityWrite', () => {
  it('实体写操作失效列表、记录详情、dashboard 与收藏', () => {
    const qc = fakeClient();
    invalidateEntityWrite(qc, entityListKey.opportunity);
    const keys = qc.invalidateQueries.mock.calls.map((call) => call[0].queryKey);
    expect(keys[0]).toEqual(['deals']);
    expect(keys).toContainEqual(['record']);
    expect(keys).toContainEqual(['dashboard']);
    expect(keys).toContainEqual(['favorites']);
  });

  it('可显式跳过收藏失效', () => {
    const qc = fakeClient();
    invalidateEntityWrite(qc, entityListKey.company, { favorites: false });
    const keys = qc.invalidateQueries.mock.calls.map((call) => call[0].queryKey);
    expect(keys).not.toContainEqual(['favorites']);
  });
});
