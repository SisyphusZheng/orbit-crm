import { z } from 'zod';
import type { WorkspaceRole } from './workspace-constants';

export const LEAD_STATUSES = {
  unclaimed: '待认领',
  claimed: '已认领',
  nurturing: '培育中',
  discarded: '已淘汰',
  converted: '已转化',
} as const;
export type LeadStatus = keyof typeof LEAD_STATUSES;

const id = z.guid('请选择有效记录');
const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `请输入${label}`).max(max, `${label}最多 ${max} 字`);
const optionalText = (label: string, max: number) =>
  z.string().trim().max(max, `${label}最多 ${max} 字`).transform((value) => value || null).nullable().optional();

export const leadCreateSchema = z.strictObject({
  title: requiredText('线索名称', 160),
  channel: requiredText('来源渠道', 80),
  sourceReference: requiredText('来源记录号', 160),
  sourceExcerpt: z.string().max(5000, '客户原话最多 5000 字')
    .refine((value) => value.trim().length > 0, '请输入客户原话'),
  companyName: optionalText('客户公司名称', 120),
  contactName: optionalText('联系人名称', 120),
});

export const leadTransferSchema = z.strictObject({ ownerId: id });
export const leadConvertSchema = z.strictObject({
  name: requiredText('商机名称', 160),
  company: z.union([
    z.strictObject({ id }),
    z.strictObject({ name: requiredText('公司名称', 120) }),
  ]),
  contact: z.union([
    z.strictObject({ id }),
    z.strictObject({
      firstName: requiredText('联系人姓名', 60),
      email: z.email('请输入有效邮箱').max(200, '邮箱最多 200 字').nullable().optional(),
    }),
  ]).nullable().optional(),
});

export const LEAD_SORT_FIELDS = ['title', 'channel', 'createdAt', 'updatedAt'] as const;
export type LeadCreateInput = z.infer<typeof leadCreateSchema>;
export type LeadConvertInput = z.infer<typeof leadConvertSchema>;

export function canManageLead(ownerId: string | null, actorId: string, role: WorkspaceRole) {
  return ownerId === actorId || role === 'owner' || role === 'admin';
}

export function leadStatus(ownerId: string | null, opportunityId: string | null, reviewOn?: string | null, discardReason?: string | null): LeadStatus {
  if (opportunityId) return 'converted';
  if (discardReason) return 'discarded';
  if (reviewOn) return 'nurturing';
  return ownerId ? 'claimed' : 'unclaimed';
}

export const leadDispositionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('nurture'),
    reviewOn: z.iso.date('请输入有效的复查日期').refine((value) => !value.startsWith('0000'), '请输入有效的复查日期'),
  }),
  z.strictObject({ action: z.literal('discard'), reason: requiredText('淘汰原因', 1000) }),
  z.strictObject({ action: z.literal('restore') }),
]);
export type LeadDispositionInput = z.infer<typeof leadDispositionSchema>;

export const LEAD_BATCH_HEADER = ['线索名称', '来源渠道', '来源记录号', '客户原话', '客户公司名称', '联系人名称'];
export const LEAD_BATCH_MAX_CHARS = 20_000;
export const LEAD_BATCH_MAX_ROWS = 50;
export const leadBatchSchema = z.strictObject({
  text: z.string().min(1, '请输入批量内容').max(LEAD_BATCH_MAX_CHARS, '批量内容最多 20,000 字'),
});
type LeadBatchRow = { line: number } & ({ input: LeadCreateInput } | { error: string });

export function parseLeadBatch(text: string): LeadBatchRow[] {
  let rowCount = 0;
  return text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).flatMap<LeadBatchRow>((source, index) => {
    const line = index + 1;
    if (!source.trim() || (index === 0 && source === LEAD_BATCH_HEADER.join('\t'))) return [];
    rowCount += 1;
    if (rowCount > LEAD_BATCH_MAX_ROWS) return [{ line, error: '单次只导入前 50 条，请分批提交此行' }];
    const fields = source.split('\t');
    if (fields.length < 4 || fields.length > 6) return [{ line, error: '需要 4 到 6 个制表符分隔的字段' }];
    const [title, channel, sourceReference, sourceExcerpt, companyName, contactName] = fields;
    const parsed = leadCreateSchema.safeParse({ title, channel, sourceReference, sourceExcerpt, companyName, contactName });
    return parsed.success
      ? [{ line, input: parsed.data }]
      : [{ line, error: parsed.error.issues[0]?.message ?? '请检查字段' }];
  });
}
