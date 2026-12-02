import { z } from 'zod';
import { contractFields, invalidContractTerm } from './contract';
import { lifecycleDate, lifecycleId, lifecycleText } from './lifecycle';

const draftFields = contractFields.omit({ companyId: true, opportunityId: true }).extend({
    startsOn: lifecycleDate,
    endsOn: lifecycleDate,
    annualFee: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, '请输入有效年费'),
    scope: lifecycleText(2000),
  });

export const salesActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open_renewal') }),
  z.strictObject({
    action: z.literal('open_expansion'),
    site: lifecycleText(160),
    scope: lifecycleText(2000),
    amount: draftFields.shape.annualFee,
    expectedCloseDate: lifecycleDate,
  }),
  z.strictObject({
    action: z.literal('decline_renewal'),
    saleId: lifecycleId,
    on: lifecycleDate,
    evidence: lifecycleText(1000),
  }),
  z.strictObject({
    action: z.literal('draft_sale'),
    saleId: lifecycleId,
    ...draftFields.shape,
  }).refine((value) => !invalidContractTerm(value), { path: ['endsOn'], message: '到期日期不能早于生效日期' }),
]);

export type SalesAction = z.infer<typeof salesActionSchema>;
export const renewalLeadDays = 90;

export function shiftBusinessDay(day: string, days: number) {
  const shifted = new Date(`${day}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

export function renewalWindowIsOpen(endsOn: string, businessDay: string) {
  return businessDay >= shiftBusinessDay(endsOn, -renewalLeadDays);
}
