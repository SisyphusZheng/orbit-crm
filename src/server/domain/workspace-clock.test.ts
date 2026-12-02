import { describe, expect, it } from 'vitest';
import { taskDateFields, workspaceBusinessDate, workspaceTimeZoneSchema } from './workspace-clock';

describe('工作区业务日', () => {
  it('使用指定时区跨午夜计算，并考虑夏令时', () => {
    expect(workspaceBusinessDate('Asia/Shanghai', new Date('2026-12-01T15:59:59Z'))).toBe('2026-12-01');
    expect(workspaceBusinessDate('Asia/Shanghai', new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02');
    expect(workspaceBusinessDate('America/New_York', new Date('2026-07-12T03:59:59Z'))).toBe('2026-07-11');
    expect(workspaceBusinessDate('America/New_York', new Date('2026-07-12T04:00:00Z'))).toBe('2026-07-12');
  });

  it('区分日历日期与明确时间，拒绝未知时区', () => {
    expect(taskDateFields('2026-12-03')).toEqual({ dueOn: '2026-12-03', dueAt: null });
    expect(taskDateFields('2026-12-03T03:00:00-04:00').dueAt?.toISOString()).toBe('2026-12-03T07:00:00.000Z');
    expect(taskDateFields(null)).toEqual({ dueAt: null, dueOn: null });
    expect(workspaceTimeZoneSchema.safeParse({ timeZone: 'Mars/Olympus' }).success).toBe(false);
  });
});
