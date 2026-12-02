import { describe, expect, it } from 'vitest';
import { extractFixture, sourceBacked, suggestionSourceSchema } from './ai-suggestion';

describe('local minutes suggestions', () => {
  it('requires a text submission carrying an explicit authorization', () => {
    const source = {
      sourceReference: 'M-1', occurredOn: '2026-12-02', mode: 'fixture',
      sourceText: '客户需求：部署苏州厂两条线。', authorized: false,
    };
    expect(suggestionSourceSchema.safeParse(source).success).toBe(false);
    expect(suggestionSourceSchema.safeParse({ ...source, authorized: true, sourceText: 'https://example.test/minutes.pdf' }).success).toBe(false);
    const original = '  客户需求：部署苏州厂两条线。\n';
    expect(suggestionSourceSchema.parse({ ...source, sourceText: original, authorized: true }).sourceText).toBe(original);
  });

  it('extracts bounded fields with literal original references', () => {
    const source = '客户需求：部署苏州厂两条线。\nNext decision: Review Wuxi scope.';
    const result = extractFixture(source);
    expect(result.clarification).toBeNull();
    expect(result.changes.map(({ field }) => field)).toEqual(['requirement', 'nextDecision']);
    expect(sourceBacked(source, result.changes, true)).toBe(true);
    expect(sourceBacked(source, [{ field: 'requirement', after: '无锡签约', quote: '客户需求：部署苏州厂两条线。' }], true)).toBe(false);
    expect(sourceBacked(source, [{ field: 'requirement', after: '无锡签约', quote: '不存在的引用' }])).toBe(false);
  });

  it('routes contradictory and tentative evidence to clarification', () => {
    expect(extractFixture('客户需求：采购两条线。\n客户需求：不采购两条线。').changes).toEqual([]);
    expect(extractFixture('Next decision: Tentative date, awaiting approval.').clarification).toBeTruthy();
    expect(extractFixture('总部可能审批，批准人未确认。').clarification).toBeTruthy();
  });
});
