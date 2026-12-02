import { describe, expect, it } from 'vitest';
import { canManageLead, leadConvertSchema, leadCreateSchema, leadDispositionSchema, LEAD_BATCH_HEADER, leadStatus, parseLeadBatch } from './lead';

const companyId = '00000000-0000-4000-8000-0000000000aa';
const contactId = '00000000-0000-4000-8000-0000000000bb';

describe('线索', () => {
  it('保留来源中的缩进与换行，规范化可重放的来源键', () => {
    const sourceExcerpt = '  客户原话：希望先在苏州试点。\n\n    不代表总部已批准。  ';
    expect(leadCreateSchema.parse({
      title: '苏州工厂', channel: ' 展会 ', sourceReference: ' 2026-38 ', sourceExcerpt,
    })).toMatchObject({ channel: '展会', sourceReference: '2026-38', sourceExcerpt });
  });

  it('只接受已有或新建的明确关联目标，拒绝越权写入负责人或工作区', () => {
    const conversion = { name: '苏州首单', company: { id: companyId }, contact: { id: contactId } };
    expect(leadConvertSchema.safeParse(conversion).success).toBe(true);
    expect(leadConvertSchema.safeParse({ ...conversion, ownerId: contactId }).success).toBe(false);
    expect(leadConvertSchema.safeParse({ ...conversion, contact: { id: contactId, firstName: '复写' } }).success).toBe(false);
    expect(leadConvertSchema.safeParse({ ...conversion, company: { name: '新公司' }, contact: { firstName: '陈晓' } }).success).toBe(true);
  });

  it('成员仅能处理自己负责的线索，管理员可以移交其他人的线索', () => {
    expect(canManageLead(null, 'first', 'member')).toBe(false);
    expect(canManageLead('other', 'first', 'member')).toBe(false);
    expect(canManageLead('first', 'first', 'member')).toBe(true);
    expect(canManageLead('other', 'first', 'admin')).toBe(true);
  });
});

describe('线索培育和批量输入', () => {
  it('区分待培育、淘汰和已转化，并校验复查日期', () => {
    expect(leadStatus('actor', null, '2026-12-04')).toBe('nurturing');
    expect(leadStatus('actor', null, null, '预算中止')).toBe('discarded');
    expect(leadStatus('actor', 'deal', null, null)).toBe('converted');
    expect(leadDispositionSchema.safeParse({ action: 'nurture', reviewOn: '2026-02-29' }).success).toBe(false);
  });

  it('按实际行号报告错误，保留同公司两位联系人与原句空格', () => {
    const text = [
      LEAD_BATCH_HEADER.join('\t'),
      '苏州展会\t展会\t01\t  可以先试点。  \t海岳\t章工',
      '',
      '缺原话\t展会\t02',
      '苏州展会\t展会\t03\t采购会一起评估。\t海岳\t顾工',
    ].join('\r\n');
    const result = parseLeadBatch(text);
    expect(result.map(({ line }) => line)).toEqual([2, 4, 5]);
    expect(result[0]).toMatchObject({ input: { contactName: '章工', sourceExcerpt: '  可以先试点。  ' } });
    expect(result[1]).toMatchObject({ error: expect.any(String) });
    expect(result[2]).toMatchObject({ input: { contactName: '顾工' } });
  });
});
