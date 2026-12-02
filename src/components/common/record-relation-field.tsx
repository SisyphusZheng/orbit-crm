'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type Ref } from 'react';
import { EntityFormField } from '@/components/common/entity-form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, buildQuery } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { personName, type Paginated, type Person } from '@/lib/types';

export type RecordChoice = { id: string; name: string };

const PAGE_SIZE = 25;
const selectClass = 'h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base md:text-sm focus-visible:outline-ring disabled:opacity-50 aria-invalid:border-destructive';

export function RecordRelationField({
  label,
  path,
  companyId,
  initialSearch = '',
  disabled = false,
  required = false,
  error,
  selection,
  selectRef,
  onBlur,
  onSelect,
}: {
  label: string;
  path: 'companies' | 'opportunities' | 'people';
  companyId?: string;
  initialSearch?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  selection: RecordChoice | null;
  selectRef: Ref<HTMLSelectElement>;
  onBlur?: () => void;
  onSelect: (selection: RecordChoice | null) => void;
}) {
  const [input, setInput] = useState(initialSearch.slice(0, 100));
  const [search, setSearch] = useState(initialSearch.trim().slice(0, 100));
  const [page, setPage] = useState(1);

  useEffect(() => {
    const value = input.trim();
    if (value === search) return;
    const timer = setTimeout(() => {
      setSearch(value);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [input, search]);

  const queryKey = {
    companies: queryKeys.companies.relationOptions(page, search),
    opportunities: queryKeys.deals.companyOptions(companyId, page, search),
    people: queryKeys.people.companyOptions(companyId, page, search),
  }[path];
  const choices = useQuery({
    queryKey,
    enabled: !disabled,
    queryFn: async ({ signal }) => {
      const sortBy = path === 'people' ? 'firstName' : 'name';
      const result = await api<Paginated<RecordChoice | Person>>(
        `/${path}${buildQuery({ companyId, page, search, pageSize: PAGE_SIZE, sortBy, order: 'asc' })}`,
        { signal },
      );
      return {
        ...result,
        items: result.items.map((item) => ({
          id: item.id,
          name: 'firstName' in item ? personName(item) : item.name,
        })),
      };
    },
  });
  const items = choices.data?.items ?? [];
  const options = selection && !items.some(({ id }) => id === selection.id)
    ? [selection, ...items]
    : items;
  const lastPage = Math.max(1, Math.ceil((choices.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="min-w-0 space-y-2">
      <EntityFormField label={label} required={required} error={error}>
        {(attrs) => (
          <select
            {...attrs}
            ref={selectRef}
            disabled={disabled}
            className={selectClass}
            value={selection?.id ?? ''}
            onBlur={onBlur}
            onChange={(event) => onSelect(options.find(({ id }) => id === event.target.value) ?? null)}
          >
            <option value="">{required ? `请选择${label}` : `暂不设置${label}`}</option>
            {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </EntityFormField>
      <Input
        type="search"
        aria-label={`搜索${label}`}
        placeholder={`搜索${label}`}
        maxLength={100}
        value={input}
        disabled={disabled}
        onChange={(event) => setInput(event.target.value)}
      />
      {!disabled && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {choices.isFetching && <span role="status">正在加载选项…</span>}
          {choices.isError && (
            <>
              <span role="alert">选项加载失败</span>
              <Button type="button" size="xs" variant="outline" onClick={() => void choices.refetch()}>重试</Button>
            </>
          )}
          {choices.isSuccess && (
            <>
              <span aria-live="polite">{items.length ? `第 ${page} / ${lastPage} 页` : '没有匹配选项'}</span>
              {page > 1 && (
                <Button type="button" size="xs" variant="outline" aria-label={`${label}上一页`} onClick={() => setPage(page - 1)}>上一页</Button>
              )}
              {page < lastPage && (
                <Button type="button" size="xs" variant="outline" aria-label={`${label}下一页`} onClick={() => setPage(page + 1)}>下一页</Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
