import { z } from 'zod';

export const DEFAULT_WORKSPACE_TIME_ZONE = 'Asia/Shanghai';

export const workspaceTimeZoneSchema = z.strictObject({
  timeZone: z.string().trim().min(1).max(100).refine((timeZone) => {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(timeZone)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone });
      return true;
    } catch {
      return false;
    }
  }, '请输入有效的 IANA 时区，例如 Asia/Shanghai'),
});

export function workspaceBusinessDate(timeZone: string, now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find(({ type }) => type === 'year')?.value.padStart(4, '0');
  const month = parts.find(({ type }) => type === 'month')?.value;
  const day = parts.find(({ type }) => type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

export function taskDateFields(value?: string | null) {
  if (!value) return { dueAt: null, dueOn: null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { dueAt: null, dueOn: value };
  return { dueAt: new Date(value), dueOn: null };
}

export type WorkspaceClock = { timeZone: string; businessDate: string };

export function workspaceClock(timeZone: string): WorkspaceClock {
  return { timeZone, businessDate: workspaceBusinessDate(timeZone) };
}
