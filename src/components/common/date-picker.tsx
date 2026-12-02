'use client';

import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface DatePickerProps {
  id?: string;
  /** ISO 日期字符串 yyyy-MM-dd，空串表示未选择 */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** 无可见 label 时必填，读屏会念出来 */
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  /** 是否显示「清除」 */
  clearable?: boolean;
  /** null 表示工作区业务日正在加载。 */
  today?: string | null;
  /** 有值时是否在右侧显示「修改」提示（行内紧凑场景可关掉） */
  hideActionHint?: boolean;
}

/** 本地时区的今天（toISOString 是 UTC，跨时区会差一天，这里手动减偏移） */
function todayISO(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/**
 * 日期选择器：Popover + 原生 <input type="date">。
 *
 * 为什么不自己画日历：项目未装 react-day-picker，原生控件零依赖且自带键盘可达性
 * 与移动端滚动选择；暗色由 globals.css 的 `color-scheme: dark`（.dark 块）驱动，
 * 浏览器日历面板会自动跟随主题，不会像直接裸露 date input 那样在暗色下发白。
 */
export function DatePicker({
  id,
  value,
  onChange,
  placeholder = '选择日期',
  ariaLabel,
  className,
  disabled = false,
  clearable = true,
  today,
  hideActionHint = false,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={`${value || placeholder}${value && !hideActionHint ? ' 修改' : ''}，${ariaLabel}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            'flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs transition-[color,box-shadow] outline-none',
            'hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
            'disabled:cursor-not-allowed disabled:opacity-50',
            value ? 'text-foreground' : 'text-muted-foreground',
            className,
          )}
        >
          <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{value || placeholder}</span>
          {value && !hideActionHint ? (
            <span className="ml-auto text-[12px] text-muted-foreground-weak">修改</span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[16.5rem] p-3">
        <input
          type="date"
          value={value}
          aria-label={ariaLabel}
          onChange={(event) => {
            onChange(event.target.value);
            if (event.target.value) setOpen(false);
          }}
          className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <div className="mt-2 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={today === null}
            onClick={() => {
              onChange(today ?? todayISO());
              setOpen(false);
            }}
          >
            今天
          </Button>
          {clearable ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
            >
              清除
            </Button>
          ) : (
            <span />
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
