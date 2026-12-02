import { describe, expect, it } from 'vitest';
import {
  ENTITY_PATH,
  TARGET_LABEL,
  recordName,
} from '@/components/records/record-types';
import type { Company, Opportunity, Person } from '@/lib/types';

const company = { id: 'c1', name: 'Acme Corp' } as Company;
const person = { id: 'p1', firstName: 'Ada', lastName: 'Lovelace' } as Person;
const personNoLastName = { id: 'p2', firstName: 'Grace', lastName: null } as Person;
const opportunity = { id: 'o1', name: '年度框架协议' } as Opportunity;

describe('记录抽屉的实体映射', () => {
  it('目标类型 → 中文标签', () => {
    expect(TARGET_LABEL).toEqual({ company: '公司', person: '联系人', opportunity: '商机' });
  });

  it('目标类型 → API 路径', () => {
    expect(ENTITY_PATH).toEqual({
      company: 'companies',
      person: 'people',
      opportunity: 'opportunities',
    });
  });

  it('recordName 按类型取名：公司/商机取 name，联系人拼接姓名', () => {
    expect(recordName(company, 'company')).toBe('Acme Corp');
    expect(recordName(opportunity, 'opportunity')).toBe('年度框架协议');
    expect(recordName(person, 'person')).toBe('Ada Lovelace');
    expect(recordName({ ...person, firstName: '志远', lastName: '高' }, 'person')).toBe('高志远');
    expect(recordName(personNoLastName, 'person')).toBe('Grace');
  });

  it('记录未加载时返回空串（抽屉标题兜底）', () => {
    expect(recordName(undefined, 'company')).toBe('');
  });
});
