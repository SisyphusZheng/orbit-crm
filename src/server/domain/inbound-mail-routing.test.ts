import { describe, expect, it } from 'vitest';
import { resolveInboundWorkspaceId } from './inbound-mail-routing';

const sales = '00000000-0000-4000-8000-0000000000aa';
const partners = '00000000-0000-4000-8000-0000000000bb';
const config = JSON.stringify({ 'sales@example.com': sales, 'partners@example.com': partners });

describe('入站邮件工作区路由', () => {
  it('从 SMTP 收件地址选择工作区，保留地址本身的路由区分', () => {
    expect(resolveInboundWorkspaceId(config, ' Sales@Example.com ')).toBe(sales);
    expect(resolveInboundWorkspaceId(config, 'partners@example.com')).toBe(partners);
  });

  it('未知收件地址返回 404', () => {
    expect(() => resolveInboundWorkspaceId(config, 'other@example.com')).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });

  it.each([undefined, 'bad json', '[]', '{"sales@example.com":"bad id"}', '{"Sales@example.com":"00000000-0000-4000-8000-0000000000aa"}'])(
    '缺少或无效配置返回 503 (%s)',
    (routes) => {
      expect(() => resolveInboundWorkspaceId(routes, 'sales@example.com')).toThrow(
        expect.objectContaining({ status: 503 }),
      );
    },
  );
});
