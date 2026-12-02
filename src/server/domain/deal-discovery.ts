import { z } from 'zod';

export const PROCUREMENT_ROLES = {
  budget_owner: '预算批准人',
  decision_maker: '最终决策人',
  advisor: '采购顾问',
  acceptance_owner: '客户验收人',
  sponsor: '客户项目推动人',
} as const;

export const PILOT_MODES = {
  undecided: '尚未决定',
  required: '需要试点',
  waived: '免试点',
  exception: '授权例外',
} as const;

export const PILOT_RESULTS = {
  pending: '待验收',
  passed: '已通过',
  failed: '未通过',
} as const;

const keys = <Labels extends Record<string, string>>(labels: Labels) => Object.keys(labels) as (keyof Labels & string)[];

export const procurementRoleSchema = z.strictObject({
  personId: z.guid('请选择有效联系人'),
  role: z.enum(keys(PROCUREMENT_ROLES)),
});

const text = (max: number) => z.string().trim().max(max).transform((value) => value || null).nullable().optional();
const date = z.iso.date('请输入有效日期').refine((value) => !value.startsWith('0000'), '请输入有效日期')
  .nullable().optional();

export const discoverySchema = z.strictObject({
  revision: z.number().int().min(0).max(2_147_483_646),
  requirement: text(2000),
  sourceReference: text(160),
  sourceExcerpt: z.string().max(5000).transform((value) => value.trim() ? value : null).nullable().optional(),
  nextDecision: text(500),
  nextDecisionOn: date,
  pilotMode: z.enum(keys(PILOT_MODES)),
  pilotScope: text(2000),
  pilotCriteria: text(2000),
  pilotResult: z.enum(keys(PILOT_RESULTS)).nullable().optional(),
  pilotReason: text(1000),
}).superRefine((value, ctx) => {
  if ((value.requirement || value.sourceReference || value.sourceExcerpt) &&
      !(value.requirement && value.sourceReference && value.sourceExcerpt)) {
    ctx.addIssue({ code: 'custom', path: ['sourceReference'], message: '需求、出处和客户原话需一并填写' });
  }
  if (value.pilotMode === 'required' && (!value.pilotScope || !value.pilotCriteria)) {
    ctx.addIssue({ code: 'custom', path: ['pilotScope'], message: '请填写试点范围和验收标准' });
  }
  if (needsPilotApproval(value.pilotMode) && !value.pilotReason) {
    ctx.addIssue({ code: 'custom', path: ['pilotReason'], message: '请填写免试点或授权例外的理由' });
  }
});

export type DiscoveryInput = z.infer<typeof discoverySchema>;
export type ProcurementRoleInput = z.infer<typeof procurementRoleSchema>;
export type PilotMode = keyof typeof PILOT_MODES;
export type PilotResult = keyof typeof PILOT_RESULTS;

export function needsPilotApproval(mode: PilotMode) {
  return mode === 'waived' || mode === 'exception';
}
