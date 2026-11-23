'use client';

import { useQuery } from '@tanstack/react-query';
import { Building2, LayoutDashboard, ListTodo, Target, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { api, buildQuery } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { SearchResults } from '@/lib/types';
import { OPEN_COMMAND_PALETTE_EVENT } from './command-palette-events';

const NAV_ITEMS = [
  { href: '/dashboard', label: '仪表盘', icon: LayoutDashboard },
  { href: '/companies', label: '公司', icon: Building2 },
  { href: '/people', label: '联系人', icon: Users },
  { href: '/deals', label: '商机', icon: Target },
  { href: '/tasks', label: '任务', icon: ListTodo },
] as const;

/** ⌘K 全局命令面板：页面导航 + 跨实体搜索 */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
        // ⌘K 开、关都清空搜索词，避免下一次打开残留旧结果（不在 effect 内同步 setState）
        setQuery('');
      }
    }
    // 侧边栏「搜索…」入口：命令面板已挂载时直接打开，不把 cmdk 依赖带进侧边栏 chunk
    function onOpenRequest() {
      setOpen(true);
      setQuery('');
    }
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenRequest);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenRequest);
    };
  }, []);

  const searchQuery = useQuery({
    queryKey: queryKeys.commandSearch(query.trim()),
    enabled: open && query.trim().length > 0,
    queryFn: () => api<SearchResults>(`/search${buildQuery({ q: query.trim() })}`),
  });

  function handleOpenChange(next: boolean) {
    setOpen(next);
    setQuery('');
  }

  function navigate(href: string) {
    setOpen(false);
    router.push(href);
  }

  const results = searchQuery.data;
  const companies = results?.companies ?? [];
  const people = results?.people ?? [];
  const opportunities = results?.opportunities ?? [];
  const hasResults = companies.length + people.length + opportunities.length > 0;

  return (
    <CommandDialog open={open} onOpenChange={handleOpenChange} shouldFilter={false}>
      <CommandInput
        placeholder="搜索公司、联系人、商机，或跳转页面…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {query.trim().length > 0 && !searchQuery.isFetching ? '没有匹配结果' : '输入关键词搜索…'}
        </CommandEmpty>

        {hasResults && (
          <>
            {companies.length > 0 && (
              <CommandGroup heading="公司">
                {companies.map((company) => (
                  <CommandItem
                    key={company.id}
                    onSelect={() => navigate(`/companies?record=${company.id}`)}
                  >
                    <Building2 className="size-4 text-muted-foreground" />
                    <span>{company.name}</span>
                    {company.subtitle && (
                      <span className="ml-auto text-xs text-muted-foreground">{company.subtitle}</span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {people.length > 0 && (
              <CommandGroup heading="联系人">
                {people.map((person) => (
                  <CommandItem key={person.id} onSelect={() => navigate(`/people?record=${person.id}`)}>
                    <Users className="size-4 text-muted-foreground" />
                    <span>{person.name}</span>
                    {person.subtitle && (
                      <span className="ml-auto text-xs text-muted-foreground">{person.subtitle}</span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {opportunities.length > 0 && (
              <CommandGroup heading="商机">
                {opportunities.map((opportunity) => (
                  <CommandItem
                    key={opportunity.id}
                    onSelect={() => navigate(`/deals?record=${opportunity.id}`)}
                  >
                    <Target className="size-4 text-muted-foreground" />
                    <span>{opportunity.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandSeparator />
          </>
        )}

        <CommandGroup heading="页面">
          {NAV_ITEMS.map((item) => (
            <CommandItem key={item.href} onSelect={() => navigate(item.href)}>
              <item.icon className="size-4 text-muted-foreground" />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
