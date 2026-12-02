import { describe, expect, it } from 'vitest';
import {
  companyCreateSchema,
  companyListQuerySchema,
  companyUpdateSchema,
  emailListQuerySchema,
  emailSendSchema,
  favoriteCreateSchema,
  inboundEmailSchema,
  isUuid,
  noteCreateSchema,
  opportunityCreateSchema,
  opportunityListQuerySchema,
  opportunityMoveSchema,
  personCreateSchema,
  personListQuerySchema,
  searchQuerySchema,
  taskCreateSchema,
  taskListQuerySchema,
} from '@/server/api/schemas';
import { DEFAULT_LOST_REASON, LOST_REASONS } from '@/server/domain/lost-reasons';

const UUID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const UUID2 = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('uuid 守卫', () => {
  it('接受合法 uuid（大小写不敏感）', () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid(UUID.toUpperCase())).toBe(true);
  });

  it('拒绝非法路径参数', () => {
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('123')).toBe(false);
    expect(isUuid('')).toBe(false);
  });
});

describe('公司 schema', () => {
  it('名称必填、trim、最长 120', () => {
    expect(companyCreateSchema.safeParse({ name: '  Acme  ' }).success).toBe(true);
    expect(companyCreateSchema.parse({ name: '  Acme  ' }).name).toBe('Acme');
    expect(companyCreateSchema.safeParse({ name: '' }).success).toBe(false);
    expect(companyCreateSchema.safeParse({ name: 'x'.repeat(121) }).success).toBe(false);
  });

  it('employees 空字符串归一为 null，负数/超上限拒绝', () => {
    expect(companyCreateSchema.parse({ name: 'A', employees: '' }).employees).toBeNull();
    expect(companyCreateSchema.parse({ name: 'A', employees: '120' }).employees).toBe(120);
    expect(companyCreateSchema.safeParse({ name: 'A', employees: -1 }).success).toBe(false);
    expect(companyCreateSchema.safeParse({ name: 'A', employees: 1_000_001 }).success).toBe(false);
  });

  it('update 为 partial：只带一个字段也合法', () => {
    expect(companyUpdateSchema.safeParse({ industry: '软件' }).success).toBe(true);
    expect(companyUpdateSchema.safeParse({}).success).toBe(true);
  });

  it('列表查询：分页边界与排序白名单', () => {
    expect(companyListQuerySchema.parse({ page: '2', pageSize: '20' })).toMatchObject({
      page: 2,
      pageSize: 20,
    });
    expect(companyListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(companyListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(companyListQuerySchema.safeParse({ sortBy: 'name' }).success).toBe(true);
    // 非白名单字段不能进排序，防 SQL 注入/500
    expect(companyListQuerySchema.safeParse({ sortBy: 'id; DROP TABLE companies' }).success).toBe(false);
    expect(companyListQuerySchema.safeParse({ order: 'asc' }).success).toBe(true);
    expect(companyListQuerySchema.safeParse({ order: 'random' }).success).toBe(false);
  });
});

describe('联系人 schema', () => {
  it('firstName 必填，companyId 可为空', () => {
    expect(personCreateSchema.safeParse({ firstName: 'Ada' }).success).toBe(true);
    expect(personCreateSchema.safeParse({ firstName: ' ' }).success).toBe(false);
    expect(personCreateSchema.parse({ firstName: 'Ada', companyId: null }).companyId).toBeNull();
    expect(personCreateSchema.safeParse({ firstName: 'Ada', companyId: UUID }).success).toBe(true);
    expect(personCreateSchema.safeParse({ firstName: 'Ada', companyId: 'abc' }).success).toBe(false);
  });

  it('列表支持按公司过滤', () => {
    expect(personListQuerySchema.parse({ companyId: UUID }).companyId).toBe(UUID);
  });
});

describe('商机 schema', () => {
  it('stageId 必须是 uuid，金额上限 9,999,999,999.99（列精度 12,2）', () => {
    expect(opportunityCreateSchema.safeParse({ name: '大单', stageId: UUID }).success).toBe(true);
    expect(opportunityCreateSchema.safeParse({ name: '大单', stageId: 'abc' }).success).toBe(false);
    expect(opportunityCreateSchema.safeParse({ name: '大单', stageId: UUID, amount: 9_999_999_999.99 }).success).toBe(true);
    expect(opportunityCreateSchema.safeParse({ name: '大单', stageId: UUID, amount: 1e10 }).success).toBe(false);
  });

  it('日期拒绝非法日历值（旧实现会漏到 pg 变 500）', () => {
    expect(opportunityCreateSchema.safeParse({ name: 'A', stageId: UUID, expectedCloseDate: '2026-03-01' }).success).toBe(true);
    expect(opportunityCreateSchema.safeParse({ name: 'A', stageId: UUID, expectedCloseDate: '2026-03-01T10:00:00Z' }).success).toBe(true);
    expect(opportunityCreateSchema.safeParse({ name: 'A', stageId: UUID, expectedCloseDate: '2024-13-45' }).success).toBe(false);
    expect(opportunityCreateSchema.safeParse({ name: 'A', stageId: UUID, expectedCloseDate: '2024-02-30' }).success).toBe(false);
    expect(opportunityCreateSchema.safeParse({ name: 'A', stageId: UUID, expectedCloseDate: 'not-a-date' }).success).toBe(false);
  });

  it('输单原因只接受枚举值', () => {
    expect(LOST_REASONS).toContain(DEFAULT_LOST_REASON);
    expect(opportunityMoveSchema.safeParse({ stageId: UUID, lostReason: 'price' }).success).toBe(true);
    expect(opportunityMoveSchema.safeParse({ stageId: UUID, lostReason: 'because' }).success).toBe(false);
    expect(opportunityMoveSchema.safeParse({ stageId: UUID }).success).toBe(true);
  });

  it('看板查询上限放宽到 200', () => {
    expect(opportunityListQuerySchema.safeParse({ pageSize: 200 }).success).toBe(true);
    expect(opportunityListQuerySchema.safeParse({ pageSize: 201 }).success).toBe(false);
  });
});

describe('备注 / 任务 / 收藏 / 搜索', () => {
  it('备注必须带目标且正文非空、最长 2000', () => {
    expect(noteCreateSchema.safeParse({ targetType: 'company', targetId: UUID, body: '跟进' }).success).toBe(true);
    expect(noteCreateSchema.safeParse({ targetType: 'bogus', targetId: UUID, body: 'x' }).success).toBe(false);
    expect(noteCreateSchema.safeParse({ targetType: 'company', targetId: 'abc', body: 'x' }).success).toBe(false);
    expect(noteCreateSchema.safeParse({ targetType: 'company', targetId: UUID, body: '  ' }).success).toBe(false);
    expect(noteCreateSchema.safeParse({ targetType: 'company', targetId: UUID, body: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('任务挂载 targetType/targetId 必须成对', () => {
    expect(taskCreateSchema.safeParse({ title: '回访' }).success).toBe(true);
    expect(taskCreateSchema.safeParse({ title: '回访', targetType: 'company', targetId: UUID }).success).toBe(true);
    expect(taskCreateSchema.safeParse({ title: '回访', targetType: 'company' }).success).toBe(false);
    expect(taskCreateSchema.safeParse({ title: '回访', targetId: UUID }).success).toBe(false);
    expect(taskListQuerySchema.safeParse({ status: 'open' }).success).toBe(true);
    expect(taskListQuerySchema.safeParse({ status: 'archived' }).success).toBe(false);
  });

  it('收藏与搜索查询校验', () => {
    expect(favoriteCreateSchema.safeParse({ targetType: 'person', targetId: UUID }).success).toBe(true);
    expect(searchQuerySchema.safeParse({ q: 'acme' }).success).toBe(true);
    expect(searchQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
  });
});

describe('邮件 schema', () => {
  it('出站邮件：收件人含 @、正文上限、目标成对', () => {
    expect(emailSendSchema.safeParse({ to: 'a@b.com', subject: 's', body: 'b' }).success).toBe(true);
    expect(emailSendSchema.safeParse({ to: 'invalid', subject: 's', body: 'b' }).success).toBe(false);
    expect(
      emailSendSchema.safeParse({ to: 'a@b.com', subject: 's', body: 'b', targetType: 'person' }).success,
    ).toBe(false);
    expect(
      emailSendSchema.safeParse({ to: 'a@b.com', subject: 's', body: 'x'.repeat(100_001) }).success,
    ).toBe(false);
  });

  it('入站邮件给 subject/body 默认值', () => {
    const parsed = inboundEmailSchema.parse({ from: 'a@b.com', to: 'c@d.com' });
    expect(parsed.subject).toBe('');
    expect(parsed.body).toBe('');
    expect(inboundEmailSchema.safeParse({ from: 'a', to: 'c@d.com' }).success).toBe(false);
  });

  it('邮件列表查询 targetType/targetId 成对', () => {
    expect(emailListQuerySchema.safeParse({ targetType: 'company', targetId: UUID2 }).success).toBe(true);
    expect(emailListQuerySchema.safeParse({ targetType: 'company' }).success).toBe(false);
  });
});
