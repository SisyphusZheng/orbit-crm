import { describe, expect, it } from 'vitest';
import { discoverySchema } from './deal-discovery';

const base = { revision: 0, pilotMode: 'undecided' };

describe('需求发现和试点校验', () => {
  it('需求、出处和原话成组，保留原话原样', () => {
    expect(discoverySchema.safeParse({ ...base, requirement: '扫描生产工单' }).success).toBe(false);
    const sourceExcerpt = '  客户说：希望七月能排一期试点，预算未定。  ';
    expect(discoverySchema.parse({
      ...base, requirement: '扫描生产工单', sourceReference: '初次现场会', sourceExcerpt,
    }).sourceExcerpt).toBe(sourceExcerpt);
  });

  it('必需试点要有范围和通过标准，例外要有说明', () => {
    expect(discoverySchema.safeParse({ ...base, pilotMode: 'required' }).success).toBe(false);
    expect(discoverySchema.safeParse({ ...base, pilotMode: 'exception' }).success).toBe(false);
    expect(discoverySchema.safeParse({
      ...base, pilotMode: 'required', pilotScope: '苏州一厂', pilotCriteria: '误报低于 1%', pilotResult: 'passed',
    }).success).toBe(true);
  });
});
