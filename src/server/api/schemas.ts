import { z } from 'zod';
import { CONTRACT_SORT_FIELDS } from '../domain/contract';
import { LEAD_SORT_FIELDS, LEAD_STATUSES } from '../domain/lead';
import { LOST_REASONS } from '../domain/lost-reasons';

/**
 * API 校验 schema 集中定义：Hono 端用于请求校验，前端直接复用类型
 * （type-only import 不引入服务端代码，保持边界干净）。
 */

// 版本兼容：不依赖 zod 特定版本的 uuid/email 便捷 API，用正则显式约束
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = z.string().regex(UUID_PATTERN, '非法 ID');

/** 路径参数 :id 的运行时校验（非法 ID 应 404 而非 500） */
export const isUuid = (value: string) => UUID_PATTERN.test(value);
const optionalText = z.string().trim().max(200, '最多可输入 200 个字符').optional().nullable();
const optionalUuid = uuid.optional().nullable();

/** 表单空字符串统一转 null，避免 z.coerce.number() 把 '' 变成 0 */
const optionalNumber = (max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(0, '请输入非负数').max(max, `数值不能超过 ${max.toLocaleString('zh-CN')}`).nullable().optional(),
  );

export const targetTypeSchema = z.enum(['company', 'person', 'opportunity']);
export type TargetTypeValue = z.infer<typeof targetTypeSchema>;

/**
 * 日期：YYYY-MM-DD 或 RFC3339 时间串。
 * 用 zod 的 iso 语义校验（会拒绝 2024-13-45 / 2024-02-30 这类非法日历日期），
 * 旧实现只校验格式，非法日期会一路打到 pg 变成 500。
 */
const optionalDate = z
  .union([z.iso.date(), z.iso.datetime({ offset: true }), z.iso.datetime()])
  .optional()
  .nullable();
const taskDate = optionalDate.refine((value) => !value?.startsWith('0000'), '请输入有效日期');

function listQuery<T extends readonly [string, ...string[]]>(sortFields: T, maxPageSize = 100) {
  return z.object({
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(sortFields).optional(),
    order: z.enum(['asc', 'desc']).optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(maxPageSize).optional(),
  });
}

export const contractListQuerySchema = listQuery(CONTRACT_SORT_FIELDS).extend({
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
  companyId: z.guid().optional(),
  renewalDue: z.literal('1').optional(),
});
export const leadListQuerySchema = listQuery(LEAD_SORT_FIELDS).extend({
  status: z.enum(Object.keys(LEAD_STATUSES) as (keyof typeof LEAD_STATUSES)[]).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
});

// ---------- 公司 ----------
export const companySortFields = ['name', 'domain', 'industry', 'employees', 'createdAt', 'updatedAt'] as const;
export const companyListQuerySchema = listQuery(companySortFields);
export const companyCreateSchema = z.object({
  name: z.string().trim().min(1, '公司名称必填').max(120),
  domain: optionalText,
  industry: optionalText,
  phone: optionalText,
  website: optionalText,
  address: optionalText,
  employees: optionalNumber(1_000_000),
});
export const companyUpdateSchema = companyCreateSchema.partial();

// ---------- 联系人 ----------
export const personSortFields = ['firstName', 'lastName', 'email', 'jobTitle', 'createdAt', 'updatedAt'] as const;
export const personListQuerySchema = listQuery(personSortFields).extend({
  companyId: optionalUuid,
});
export const personCreateSchema = z.object({
  firstName: z.string().trim().min(1, '名字必填').max(60),
  lastName: optionalText,
  email: optionalText,
  phone: optionalText,
  jobTitle: optionalText,
  companyId: optionalUuid,
});
export const personUpdateSchema = personCreateSchema.partial();

// ---------- 商机 ----------
export const opportunitySortFields = ['name', 'amount', 'expectedCloseDate', 'createdAt', 'updatedAt'] as const;
// 看板一次拉全量阶段数据，上限放宽到 200（与服务层一致）
export const opportunityListQuerySchema = listQuery(opportunitySortFields, 200).extend({
  stageId: optionalUuid,
  companyId: optionalUuid,
  contactId: optionalUuid,
});
export const lostReasonSchema = z.enum(LOST_REASONS);
export const MAX_OPPORTUNITY_AMOUNT = 9_999_999_999.99;
export const opportunityCreateSchema = z.object({
  name: z.string().trim().min(1, '商机名称必填').max(160),
  stageId: uuid,
  // numeric(12,2) 上限 9,999,999,999.99；超限会触发 pg 22003 → 500，这里直接挡在 API 层
  amount: optionalNumber(MAX_OPPORTUNITY_AMOUNT),
  companyId: optionalUuid,
  contactId: optionalUuid,
  expectedCloseDate: optionalDate,
  /** 仅当目标阶段是 Lost 时有意义；服务端终态维护逻辑会兜底为 other */
  lostReason: lostReasonSchema.optional().nullable(),
});
export const opportunityUpdateSchema = opportunityCreateSchema.partial();
export const opportunityMoveSchema = z.object({
  stageId: uuid,
  lostReason: lostReasonSchema.optional(),
});

// ---------- 工作区（多租户） ----------
export const workspaceCreateSchema = z.object({
  name: z.string().trim().min(1, '工作区名称必填').max(80),
});

// ---------- 管道阶段 ----------
export const pipelineStagesQuerySchema = z.void();

// ---------- 备注 ----------
export const noteListQuerySchema = z.object({ targetType: targetTypeSchema, targetId: uuid });
export const noteCreateSchema = z.object({
  targetType: targetTypeSchema,
  targetId: uuid,
  body: z.string().trim().min(1, '备注内容必填').max(2000),
});

// ---------- 任务 ----------
export const taskListQuerySchema = z
  .object({
    dueFrom: z.iso.datetime({ offset: true }).optional(),
    dueBefore: z.iso.datetime({ offset: true }).optional(),
    due: z.enum(['today', 'overdue']).optional(),
    status: z.enum(['open', 'done']).optional(),
    targetType: targetTypeSchema.optional(),
    targetId: optionalUuid,
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  .refine((v) => Boolean(v.targetType) === Boolean(v.targetId), {
    message: 'targetType 与 targetId 必须成对出现',
  });
export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, '任务标题必填').max(160),
  body: optionalText,
  targetType: targetTypeSchema.optional().nullable(),
  targetId: optionalUuid,
  dueAt: taskDate,
}).refine((v) => Boolean(v.targetType) === Boolean(v.targetId), {
  message: 'targetType 与 targetId 必须成对出现',
});
export const taskUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  body: optionalText,
  status: z.enum(['open', 'done']).optional(),
  dueAt: taskDate,
});

// ---------- 时间线 / 收藏 / 搜索 ----------
export const activityListQuerySchema = z.object({ targetType: targetTypeSchema, targetId: uuid });
export const favoriteCreateSchema = z.object({ targetType: targetTypeSchema, targetId: uuid });
export const favoriteDeleteQuerySchema = z.object({ targetType: targetTypeSchema, targetId: uuid });
export const searchQuerySchema = z.object({ q: z.string().trim().min(1).max(100) });

// ---------- 邮件（Resend 出站 / Email Worker 入站） ----------
export const emailListQuerySchema = z
  .object({ targetType: targetTypeSchema.optional(), targetId: optionalUuid })
  .refine((v) => Boolean(v.targetType) === Boolean(v.targetId), {
    message: 'targetType 与 targetId 必须成对出现',
  });
export const emailSendSchema = z.object({
  targetType: targetTypeSchema.optional().nullable(),
  targetId: optionalUuid,
  to: z.string().trim().min(3).max(200).refine((v) => v.includes('@'), '收件人邮箱不合法'),
  subject: z.string().trim().min(1, '邮件主题必填').max(200),
  body: z.string().min(1, '邮件正文必填').max(100_000),
  isHtml: z.boolean().optional(),
}).refine((v) => Boolean(v.targetType) === Boolean(v.targetId), {
  message: 'targetType 与 targetId 必须成对出现',
});
/** Resend 状态回调（email.delivered / email.bounced 等）按 providerMessageId 回写 */
export const resendStatusSchema = z.object({
  type: z.string().min(1),
  data: z.object({
    email_id: z.string().min(1),
  }),
});
/** 入站邮件（Cloudflare Email Worker 转发），共享密钥校验 */
export const inboundEmailSchema = z.object({
  from: z.string().trim().min(3).max(200),
  to: z.string().trim().max(200).pipe(z.email()),
  subject: z.string().max(300).default(''),
  body: z.string().max(200_000).default(''),
  messageId: z.string().max(300).optional().nullable(),
});
