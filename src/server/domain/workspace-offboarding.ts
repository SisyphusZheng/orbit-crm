import { z } from 'zod';

export const memberOffboardSchema = z.strictObject({
  departingId: z.guid('请选择离开的成员'),
  replacementId: z.guid('请选择接手成员'),
}).refine(({ departingId, replacementId }) => departingId !== replacementId, {
  path: ['replacementId'],
  message: '请选择另一位成员接手',
});

export type MemberOffboardInput = z.infer<typeof memberOffboardSchema>;
