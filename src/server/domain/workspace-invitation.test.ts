import { describe, expect, it } from 'vitest';
import { invitationAcceptSchema, invitationCreateSchema } from './workspace-invitation';

describe('成员邀请', () => {
  it('规范受邀邮箱，不允许邀请者提升受邀人角色', () => {
    expect(invitationCreateSchema.parse({ email: ' Tenant.B@Example.com ' })).toEqual({ email: 'tenant.b@example.com' });
    expect(invitationCreateSchema.safeParse({ email: 'tenant.b@example.com', role: 'owner' }).success).toBe(false);
  });

  it('仅接受服务器签发格式的邀请凭据', () => {
    expect(invitationAcceptSchema.safeParse({ token: 'A'.repeat(43) }).success).toBe(true);
    expect(invitationAcceptSchema.safeParse({ token: 'bad-token' }).success).toBe(false);
  });
});
