import { describe, expect, it } from 'vitest';
import { deliveryActionSchema, milestoneIssue } from './lifecycle';

const submit = {
  action: 'submit',
  expectedVersion: 0,
  implementerId: '00000000-0000-4000-8000-000000000001',
  acceptanceContactId: '00000000-0000-4000-8000-000000000002',
  site: '苏州工厂',
  includedScope: '两条生产线',
  excludedScope: '无锡厂',
  plannedGoLiveOn: '2026-01-03',
  scheduleBasis: '已签合同附件',
  openQuestions: '客户待确认登录账号数量',
};

describe('delivery inputs', () => {
  it('requires return feedback and rejects unsupported scope fields', () => {
    expect(deliveryActionSchema.safeParse({ action: 'return', version: 1, feedback: ' ' }).success).toBe(false);
    expect(deliveryActionSchema.safeParse(submit).success).toBe(true);
    expect(deliveryActionSchema.safeParse({ ...submit, workspaceId: submit.implementerId }).success).toBe(false);
  });

  it('keeps customer acceptance separate from recorded actual go-live', () => {
    const today = '2026-01-10';
    expect(milestoneIssue('customer_acceptance', '2026-01-06', today, null)).toBe('请先登记实际上线');
    expect(milestoneIssue('customer_acceptance', '2026-01-04', today, '2026-01-05')).toBe('客户验收日期不能早于实际上线');
    expect(milestoneIssue('go_live', '2026-01-11', today, null)).toBe('实际日期不能晚于业务当天');
    expect(milestoneIssue('customer_acceptance', '2026-01-06', today, '2026-01-05')).toBeNull();
  });
});

describe('contract cycle clock', () => {
  it('opens on the 90-day boundary and catches up after expiration', async () => {
    const { renewalWindowIsOpen, shiftBusinessDay, salesActionSchema } = await import('./lifecycle-sales');
    expect(renewalWindowIsOpen('2026-12-31', '2026-10-01')).toBe(false);
    expect(renewalWindowIsOpen('2026-12-31', '2026-10-02')).toBe(true);
    expect(renewalWindowIsOpen('2026-12-31', '2027-01-31')).toBe(true);
    expect(shiftBusinessDay('2024-02-29', 1)).toBe('2024-03-01');
    expect(salesActionSchema.safeParse({
      action: 'draft_sale', saleId: submit.implementerId, number: 'HY-2', name: '续签',
      startsOn: '2027-01-02', endsOn: '2027-01-01', annualFee: '100000', scope: '1 条产线',
    }).success).toBe(false);
  });
});
