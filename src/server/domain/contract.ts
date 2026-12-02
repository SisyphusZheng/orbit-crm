import { z } from 'zod';
import { DEFAULT_WORKSPACE_TIME_ZONE, workspaceBusinessDate } from './workspace-clock';

export const CONTRACT_SIGN_ROLES = ['owner', 'admin'] as const;
export const CONTRACT_STATUS_LABELS = {
  draft: '草稿',
  scheduled: '待生效',
  active: '履约中',
  expired: '已到期',
} as const;

export const CONTRACT_SORT_FIELDS = ['number', 'name', 'annualFee', 'endsOn', 'createdAt'] as const;

const date = z.iso.date('请输入有效日期').refine((value) => !value.startsWith('0000'), '请输入有效日期');
export const contractFields = z.strictObject({
  number: z.string().trim().min(1, '请输入合同编号').max(80, '合同编号最多 80 字'),
  name: z.string().trim().min(1, '请输入合同名称').max(160, '合同名称最多 160 字'),
  companyId: z.guid('请选择客户公司'),
  opportunityId: z.guid('请选择关联商机').nullable().optional(),
  annualFee: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, '请输入非负金额，整数最多 10 位，小数最多 2 位')
    .nullable().optional(),
  startsOn: date.nullable().optional(),
  endsOn: date.nullable().optional(),
  scope: z.string().trim().min(1, '请输入合同范围').max(2000, '合同范围最多 2000 字').nullable().optional(),
});

type DateRange = { startsOn?: string | null; endsOn?: string | null };

export function invalidContractTerm({ startsOn, endsOn }: DateRange) {
  return Boolean(startsOn && endsOn && endsOn < startsOn);
}

export const contractDraftSchema = contractFields.refine((value) => !invalidContractTerm(value), {
  message: '到期日期不能早于生效日期',
  path: ['endsOn'],
});

export const contractUpdateSchema = contractFields.partial().extend({
  revision: z.number().int().positive().max(2_147_483_647),
});

export const contractSignSchema = contractUpdateSchema.pick({ revision: true }).extend({
  signedOn: date,
  signingEvidence: z.string().trim().min(1, '请输入签署凭据').max(1000, '签署凭据最多 1000 字'),
});

export type ContractDraftInput = z.infer<typeof contractDraftSchema>;
export type ContractUpdateInput = z.infer<typeof contractUpdateSchema>;
export type ContractSignInput = z.infer<typeof contractSignSchema>;

type SignatureDates = DateRange & { signedOn: string | null };

export function signingIssue(
  { annualFee, scope, startsOn, endsOn, signedOn }: SignatureDates & { annualFee: string | null; scope: string | null },
  today: string,
) {
  if (annualFee === null || !scope || !startsOn || !endsOn) {
    return '登记签署前，请填写合同年费、范围及起止日期';
  }
  if (invalidContractTerm({ startsOn, endsOn })) return '到期日期不能早于生效日期';
  if (!signedOn || signedOn > today) return '签署日期不能晚于今天';
  return null;
}

export type ContractStatus = keyof typeof CONTRACT_STATUS_LABELS;

export function contractBusinessDay(now = new Date()): string {
  return workspaceBusinessDate(DEFAULT_WORKSPACE_TIME_ZONE, now);
}

export function contractStatus(
  { signedOn, startsOn, endsOn }: SignatureDates,
  today: string,
): ContractStatus {
  if (!signedOn) return 'draft';
  if (startsOn && today < startsOn) return 'scheduled';
  if (endsOn && today > endsOn) return 'expired';
  return 'active';
}

export const contractApprovalSchema = contractUpdateSchema.pick({ revision: true }).extend({
  evidence: z.string().trim().min(1, '请输入批准依据').max(1000, '批准依据最多 1000 字'),
});
export type ContractApprovalInput = z.infer<typeof contractApprovalSchema>;
