import { z } from 'zod';
import { lifecycleDate, lifecycleText, lifecycleVersion } from './lifecycle';

export const SUGGESTION_FIELD_LABELS = { requirement: '客户需求', nextDecision: '下一决策' } as const;
export const SUGGESTION_MODE_LABELS = { fixture: '模拟提取', manual: '手工整理', local_model: '本地模型' } as const;

const changeSchema = z.strictObject({
  field: z.enum(['requirement', 'nextDecision']),
  after: lifecycleText(2000),
  quote: lifecycleText(5000),
}).refine(({ field, after }) => field !== 'nextDecision' || after.length <= 500, '下一决策最多 500 字');

const changesSchema = z.array(changeSchema).max(2)
  .refine((changes) => new Set(changes.map(({ field }) => field)).size === changes.length, '每个字段只能提交一项建议');

export const suggestionProposalSchema = z.strictObject({
  changes: changesSchema,
  clarification: lifecycleText(500).nullable(),
}).refine(({ changes, clarification }) => Boolean(changes.length) !== Boolean(clarification));

export const suggestionSourceSchema = z.strictObject({
  sourceReference: lifecycleText(160),
  occurredOn: lifecycleDate,
  sourceText: z.string().max(12000, '纪要最多 12000 字')
    .refine((value) => value.trim().length > 0 && !/^https?:\/\/\S+$/i.test(value.trim()), '请粘贴已获授权的纪要原文'),
  authorized: z.literal(true, '请确认已获授权'),
  mode: z.enum(['fixture', 'manual', 'local_model']),
});

const revision = lifecycleVersion.min(1).max(2_147_483_646);
const decisionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('revise'), revision, changes: changesSchema.min(1) }),
  z.strictObject({ action: z.literal('approve'), revision }),
  z.strictObject({ action: z.literal('reject'), revision, reason: lifecycleText(1000) }),
]);

export const suggestionDecisionSchema = decisionSchema;
export const suggestionReplaySchema = z.strictObject({
  eventId: lifecycleText(80),
  decision: decisionSchema,
});

export type SuggestionChange = z.infer<typeof changeSchema>;
export type SuggestionProposal = z.infer<typeof suggestionProposalSchema>;
export type SuggestionSource = z.infer<typeof suggestionSourceSchema>;
export type SuggestionDecision = z.infer<typeof suggestionDecisionSchema>;

export function sourceBacked(source: string, changes: SuggestionChange[], extractive = false) {
  return changes.every(({ after, quote }) => source.includes(quote) && (!extractive || quote.includes(after)));
}

function clarification(reason: string): SuggestionProposal {
  return { changes: [], clarification: reason };
}

export function extractFixture(source: string): SuggestionProposal {
  const changes: SuggestionChange[] = [];
  const labels = [
    ['requirement', /^\s*(?:客户需求|requirement)\s*[:：]\s*(.+)$/i],
    ['nextDecision', /^\s*(?:下一决策|next decision)\s*[:：]\s*(.+)$/i],
  ] as const;
  for (const [field, pattern] of labels) {
    const candidates = source.split(/\r?\n/).flatMap((line) => {
      const match = pattern.exec(line);
      return match ? [{ after: match[1].trim(), quote: line.trim() }] : [];
    });
    if (new Set(candidates.map(({ after }) => after)).size > 1) {
      return clarification(`纪要对「${SUGGESTION_FIELD_LABELS[field]}」存在多种说法，请确认采用哪一条原文。`);
    }
    const candidate = candidates[0];
    if (!candidate) continue;
    if (/不采购|不需要|撤回|暂|待确认|未确认|尚未|未承诺|\b(?:not|tentative|unconfirmed|awaiting approval)\b/i.test(candidate.after)) {
      return clarification(`「${SUGGESTION_FIELD_LABELS[field]}」仍有否定或暂定信息，请人工确认。`);
    }
    changes.push({ field, ...candidate });
  }
  const parsed = suggestionProposalSchema.safeParse({ changes, clarification: null });
  return parsed.success ? parsed.data : clarification('纪要缺少明确的需求或下一决策，请人工选择原文。');
}
