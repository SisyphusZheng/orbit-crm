import { describe, expect, it } from 'vitest';
import {
  contractBusinessDay,
  contractDraftSchema,
  contractStatus,
  contractUpdateSchema,
  signingIssue,
} from './contract';

const companyId = '00000000-0000-4000-8000-0000000000aa';
const draft = { number: ' HY-2026-001 ', name: ' 海岳制造合同 ', companyId };
const signed = {
  signedOn: '2026-12-01',
  startsOn: '2026-12-02',
  endsOn: '2027-12-01',
  annualFee: '120000.25',
  scope: '苏州工厂年度许可',
};

describe('合同校验与状态', () => {
  it('保留金额精度并拒绝超出数据库精度的年费', () => {
    expect(contractDraftSchema.parse({ ...draft, annualFee: '120000.25' })).toMatchObject({
      number: 'HY-2026-001',
      annualFee: '120000.25',
    });
    for (const value of ['1.234', '10000000000.00', '-1', '1e3', true]) {
      expect(contractDraftSchema.safeParse({ ...draft, annualFee: value }).success).toBe(false);
    }
  });

  it('拒绝非法日期、倒序日期和系统维护字段', () => {
    expect(contractDraftSchema.safeParse({ ...draft, startsOn: '2026-02-30' }).success).toBe(false);
    expect(contractDraftSchema.safeParse({ ...draft, startsOn: '0000-01-01' }).success).toBe(false);
    expect(contractDraftSchema.safeParse({
      ...draft, startsOn: '2026-12-02', endsOn: '2026-12-01',
    }).success).toBe(false);
    expect(contractUpdateSchema.safeParse({ revision: 1, workspaceId: companyId }).success).toBe(false);
    expect(contractUpdateSchema.safeParse({ revision: 1, signedOn: '2026-12-01' }).success).toBe(false);
  });

  it('签署需要签署信息和完整条款，签署日期不能晚于登记日', () => {
    expect(signingIssue(signed, '2026-12-02')).toBeNull();
    expect(signingIssue({ ...signed, annualFee: '0.00' }, '2026-12-02')).toBeNull();
    expect(signingIssue({ ...signed, annualFee: null }, '2026-12-02')).toContain('年费');
    expect(signingIssue({ ...signed, scope: null }, '2026-12-02')).toContain('范围');
    expect(signingIssue({ ...signed, signedOn: '2026-12-03' }, '2026-12-02')).toContain('签署日期');
  });

  it('开始日纳入履约期，结束日仍然有效', () => {
    expect(contractStatus({ ...signed, signedOn: null }, '2026-12-31')).toBe('draft');
    expect(contractStatus(signed, '2026-12-01')).toBe('scheduled');
    expect(contractStatus(signed, '2026-12-02')).toBe('active');
    expect(contractStatus(signed, '2027-12-01')).toBe('active');
    expect(contractStatus(signed, '2027-12-02')).toBe('expired');
  });

  it('业务日期在中国标准时间的午夜切换', () => {
    expect(contractBusinessDay(new Date('2026-12-01T15:59:59Z'))).toBe('2026-12-01');
    expect(contractBusinessDay(new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02');
  });
});
