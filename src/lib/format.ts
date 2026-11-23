import { format, formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';

const CURRENCY = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 0,
});

export const formatAmount = (amount: number | null | undefined) =>
  amount === null || amount === undefined ? '—' : CURRENCY.format(amount);

/** 纯日期字符串（Pg date 列，如 2026-03-01）：不做时区换算，原样展示 */
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const formatDate = (value: string | null | undefined) => {
  if (!value) return '—';
  if (DATE_ONLY_PATTERN.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : format(date, 'yyyy-MM-dd');
};

export const formatDateTime = (value: string | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : format(date, 'yyyy-MM-dd HH:mm');
};

export const formatRelative = (value: string | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : formatDistanceToNow(date, { addSuffix: true, locale: zhCN });
};

/**
 * 名称首字符头像底色。
 *
 * 去彩：原先按 id 哈希到 6 组 bg-*-100 亮色（为亮色主题设计），在暗色下会变成
 * 页面里最亮的一块，抢走数据本身的视觉权重；同时硬编码调色板绕过了 token 体系。
 * 现在统一走中性 bg-muted（暗色下自动变深），靠字重与字号区分，不再有 6 种色。
 * 保留函数签名，调用方无需改动。
 */
export function avatarColor(seed: string): string {
  void seed;
  return 'bg-muted text-muted-foreground';
}
