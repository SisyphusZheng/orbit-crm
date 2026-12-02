import { z } from 'zod';

export const lifecycleDate = z.iso.date('请输入有效日期').refine((day) => !day.startsWith('0000'), '请输入有效日期');
export const lifecycleText = (max: number) => z.string().trim().min(1, '请填写此项').max(max, `最多 ${max} 字`);
export const lifecycleVersion = z.number().int().nonnegative().max(2_147_483_647);
export const lifecycleId = z.guid().transform((id) => id.toLowerCase());

const decision = { version: lifecycleVersion.min(1) };
const milestone = { on: lifecycleDate, evidence: lifecycleText(1000) };

export const deliveryActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('submit'),
    expectedVersion: lifecycleVersion,
    implementerId: lifecycleId,
    acceptanceContactId: lifecycleId,
    site: lifecycleText(160),
    includedScope: lifecycleText(2000),
    excludedScope: lifecycleText(2000),
    plannedGoLiveOn: lifecycleDate.nullable(),
    scheduleBasis: lifecycleText(1000),
    openQuestions: lifecycleText(1000),
  }),
  z.strictObject({ action: z.literal('return'), ...decision, feedback: lifecycleText(1000) }),
  z.strictObject({ action: z.literal('accept'), ...decision }),
  z.strictObject({ action: z.literal('go_live'), ...milestone }),
  z.strictObject({ action: z.literal('customer_acceptance'), ...milestone }),
  z.strictObject({
    action: z.literal('value_review'),
    ...milestone,
    result: lifecycleText(2000),
    nextStep: lifecycleText(1000),
  }),
]);

export type DeliveryAction = z.infer<typeof deliveryActionSchema>;
export type HandoffInput = Omit<Extract<DeliveryAction, { action: 'submit' }>, 'action' | 'expectedVersion'>;

export function milestoneIssue(
  action: 'go_live' | 'customer_acceptance',
  on: string,
  today: string,
  goLiveOn: string | null,
) {
  if (on > today) return '实际日期不能晚于业务当天';
  if (action === 'customer_acceptance') {
    if (!goLiveOn) return '请先登记实际上线';
    if (on < goLiveOn) return '客户验收日期不能早于实际上线';
  }
  return null;
}

export interface LifecycleActor {
  id: string;
  name: string;
}

export interface HandoffVersion {
  version: number;
  input: HandoffInput;
  contractScope: string;
  contractSigningEvidence: string;
  acceptanceContactName: string;
  implementerName: string;
  submittedAt: string;
  submittedBy: LifecycleActor;
  decision: 'accepted' | 'returned' | null;
  feedback: string | null;
  decidedAt: string | null;
  decidedBy: LifecycleActor | null;
}

export interface DeliveryMilestone {
  on: string;
  evidence: string;
  recordedBy: LifecycleActor;
  recordedAt: string;
}

export interface ValueReview extends DeliveryMilestone {
  result: string;
  nextStep: string;
}

export interface DeliveryProject {
  id: string;
  handoffVersion: number;
  goLive: DeliveryMilestone | null;
  acceptance: DeliveryMilestone | null;
  valueReview: ValueReview | null;
}
