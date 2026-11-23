import { describe, expect, it } from 'vitest';
import {
  avatarColor,
  formatAmount,
  formatDate,
  formatDateTime,
  formatRelative,
} from '@/lib/format';

describe('formatAmount', () => {
  it('空值显示破折号', () => {
    expect(formatAmount(null)).toBe('—');
    expect(formatAmount(undefined)).toBe('—');
  });

  it('人民币千分位、无小数', () => {
    expect(formatAmount(0)).toContain('0');
    expect(formatAmount(1234567)).toContain('1,234,567');
    expect(formatAmount(1234.9)).not.toContain('.9');
  });
});

describe('formatDate', () => {
  it('date-only 字符串原样返回（不做时区换算，避免差一天）', () => {
    expect(formatDate('2026-03-01')).toBe('2026-03-01');
    expect(formatDate('2026-12-31')).toBe('2026-12-31');
  });

  it('时间戳按本地时区格式化', () => {
    // UTC 中午：在 UTC+8 与 UTC 都落在同一天，断言不受测试机时区影响
    expect(formatDate('2026-03-01T12:00:00.000Z')).toBe('2026-03-01');
  });

  it('空值与非法值不抛错', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('')).toBe('—');
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
});

describe('formatDateTime', () => {
  it('输出 yyyy-MM-dd HH:mm，非法值原样返回', () => {
    expect(formatDateTime('2026-03-01T12:00:00.000Z')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('oops')).toBe('oops');
  });
});

describe('formatRelative', () => {
  it('过去时间带「前」后缀（中文 locale）', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(formatRelative(twoDaysAgo)).toContain('前');
  });

  it('空值与非法值安全返回', () => {
    expect(formatRelative(null)).toBe('—');
    expect(formatRelative('oops')).toBe('oops');
  });
});

describe('avatarColor（去彩后为中性 token）', () => {
  it('任意 seed 都返回同一套中性色', () => {
    expect(avatarColor('acme')).toBe('bg-muted text-muted-foreground');
    expect(avatarColor('')).toBe('bg-muted text-muted-foreground');
    expect(avatarColor('company-1')).toBe(avatarColor('company-2'));
  });
});
