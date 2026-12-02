import { z } from 'zod';
import { AppError } from '../errors';

const routeSchema = z.record(z.email().refine((address) => address === address.toLowerCase()), z.guid());

/** Only the envelope recipient supplied by the Email Worker determines workspace ownership. */
export function resolveInboundWorkspaceId(config: string | undefined, recipient: string): string {
  if (!config?.trim()) throw new AppError(503, '入站邮件路由未配置');

  let routes: unknown;
  try {
    routes = JSON.parse(config);
  } catch {
    throw new AppError(503, '入站邮件路由配置无效');
  }
  const validated = routeSchema.safeParse(routes);
  if (!validated.success) throw new AppError(503, '入站邮件路由配置无效');

  const address = recipient.trim().toLowerCase();
  if (!Object.hasOwn(validated.data, address)) throw AppError.notFound('收件地址未配置');
  return validated.data[address].toLowerCase();
}
