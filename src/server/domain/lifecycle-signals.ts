import { z } from 'zod';
import { lifecycleDate, lifecycleId, lifecycleText } from './lifecycle';

const riskKind = z.enum(['decline', 'stale']);
export type RiskKind = z.infer<typeof riskKind>;

export const operationsActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('scope_change'),
    reference: lifecycleText(100),
    occurredOn: lifecycleDate,
    site: lifecycleText(160),
    requestedScope: lifecycleText(2000),
    evidence: lifecycleText(1000),
  }),
  z.strictObject({ action: z.literal('link_expansion'), changeId: lifecycleId, saleId: lifecycleId }),
  z.strictObject({
    action: z.literal('record_signal'),
    sourceType: z.enum(['manual', 'fixture']),
    sourceName: lifecycleText(100),
    sourceRecord: lifecycleText(100),
    observedAt: z.iso.datetime({ offset: true }),
    activeLines: z.number().int().nonnegative().max(1000000),
    evidence: lifecycleText(1000),
  }),
  z.strictObject({
    action: z.literal('plan_followup'),
    signalId: lifecycleId,
    kind: riskKind,
    ownerId: lifecycleId,
    cause: lifecycleText(1000),
    nextStep: lifecycleText(1000),
    reviewOn: lifecycleDate,
  }),
  z.strictObject({
    action: z.literal('complete_followup'),
    riskId: lifecycleId,
    evidence: lifecycleText(1000),
    outcome: lifecycleText(1000),
    reviewedOn: lifecycleDate,
  }),
]);

export type OperationsAction = z.infer<typeof operationsActionSchema>;

export const signalFreshDays = 7;
export function signalState(
  latest: { observedAt: string; activeLines: number },
  previous: number | null,
  now: Date,
): 'current' | RiskKind {
  if (now.getTime() - Date.parse(latest.observedAt) > signalFreshDays * 86400000) return 'stale';
  if (previous !== null && latest.activeLines < previous) return 'decline';
  return 'current';
}
