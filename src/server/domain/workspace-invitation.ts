import { z } from 'zod';

export const invitationCreateSchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email('请输入有效邮箱').max(254)),
});

export const invitationAcceptSchema = z.strictObject({
  token: z.string().trim().regex(/^[A-Za-z0-9_-]{43}$/, '邀请凭据无效'),
});

export type InvitationCreateInput = z.infer<typeof invitationCreateSchema>;
