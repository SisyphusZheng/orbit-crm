import type { Hook } from '@hono/zod-validator';
import type { Env, ValidationTargets } from 'hono';
import type { ZodType } from 'zod';

/** 取第一条 zod issue，拼成「字段: 文案」；客户端只消费 `{ error: string }`。 */
export function firstIssueMessage(error: {
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>;
}): string {
  const issue = error.issues[0];
  if (!issue) return '请求参数不合法';
  const field = issue.path
    .filter((segment): segment is string | number => typeof segment === 'string' || typeof segment === 'number')
    .join('.');
  return field ? `${field}: ${issue.message}` : issue.message;
}

/**
 * 统一校验错误契约：所有 `zValidator` 的第三个参数都传它，
 * 失败时返回 `{ error: string }`（与 AppError / onError 一致），
 * 而不是 @hono/zod-validator 默认的 `{ success:false, error:{name,message} }`。
 */
export const validationHook: Hook<
  unknown,
  Env,
  string,
  keyof ValidationTargets,
  Record<string, never>,
  ZodType
> = (result, c) => {
  if (result.success) return;
  const error = result.error as unknown as {
    issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>;
  };
  return c.json({ error: firstIssueMessage(error) }, 400);
};
