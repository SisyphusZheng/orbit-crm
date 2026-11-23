'use client';

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type OnChangeFn,
  type RowData,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Rows2, Rows3, Search, X } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';

declare module '@tanstack/react-table' {
  // 列级对齐：金额/数量等数值列用 meta.align = 'right'（表头与单元格一起右对齐 + 等宽数字）
  // 泛型参数由上游 ColumnMeta 接口定义，此处无法省略，故对 unused-vars 局部豁免。
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: 'left' | 'right';
  }
}

const isRightAligned = (meta: unknown) => (meta as { align?: 'left' | 'right' } | undefined)?.align === 'right';

type Density = 'comfortable' | 'compact';

interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  onPageChange: (page: number) => void;
  search?: string;
  onSearchChange?: (value: string) => void;
  /** 搜索框 placeholder，建议写清可搜字段：「搜索名称、域名、行业…」 */
  searchPlaceholder?: string;
  isLoading?: boolean;
  /** 加载失败信息（有值时优先展示错误态，而非伪装成空数据） */
  error?: string | null;
  /** 传了才显示「重试」 */
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  /** 右上角操作区（新建按钮等） */
  toolbar?: React.ReactNode;
  emptyLabel?: string;
  emptyHint?: string;
  emptyAction?: React.ReactNode;
}

const DENSITY_CELL: Record<Density, string> = {
  comfortable: '',
  compact: 'py-1',
};

/**
 * 通用数据表格：服务端分页 + 服务端排序 + 搜索 + 列显隐 + 行密度。
 *
 * 服务端契约：排序只认白名单字段（列的 accessorKey 必须与 API sortBy 一致）；
 * 本组件的列显隐与密度是纯前端视图偏好（不持久化，刷新回默认），
 * 服务端筛选未开放，因此**不提供筛选入口**，避免做出假交互。
 */
export function DataTable<T>({
  columns,
  data,
  total,
  page,
  pageSize,
  sorting,
  onSortingChange,
  onPageChange,
  search,
  onSearchChange,
  searchPlaceholder = '搜索…',
  isLoading,
  error,
  onRetry,
  onRowClick,
  toolbar,
  emptyLabel = '暂无数据',
  emptyHint,
  emptyAction,
}: DataTableProps<T>) {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [density, setDensity] = useState<Density>('comfortable');

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    onSortingChange,
    onColumnVisibilityChange: setColumnVisibility,
    state: { sorting, columnVisibility },
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  });

  const pageCount = table.getPageCount();
  // 列显隐只暴露「有可见文本表头」的列，操作列（无表头）不参与
  const toggleableColumns = table
    .getAllLeafColumns()
    .filter((column) => column.id !== 'actions' && typeof column.columnDef.header === 'string');

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        {onSearchChange ? (
          <div className="relative w-full max-w-xs">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search ?? ''}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="pl-8 pr-8"
            />
            {search ? (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => onSearchChange('')}
                className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5">
                <Columns3 className="size-3.5" aria-hidden="true" />
                视图
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">行密度</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={density} onValueChange={(value) => setDensity(value as Density)}>
                <DropdownMenuRadioItem value="comfortable" className="gap-2 text-sm">
                  <Rows3 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  舒适
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="compact" className="gap-2 text-sm">
                  <Rows2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  紧凑
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">显示列</DropdownMenuLabel>
              {toggleableColumns.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  className="text-sm capitalize"
                  checked={column.getIsVisible()}
                  onCheckedChange={(value) => column.toggleVisibility(Boolean(value))}
                  onSelect={(event) => event.preventDefault()}
                >
                  {String(column.columnDef.header)}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {toolbar}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const ariaSort = canSort
                    ? sorted === 'asc'
                      ? 'ascending'
                      : sorted === 'desc'
                        ? 'descending'
                        : 'none'
                    : undefined;
                  const right = isRightAligned(header.column.columnDef.meta);
                  return (
                    <TableHead key={header.id} aria-sort={ariaSort} className={right ? 'text-right' : undefined}>
                      {canSort ? (
                        <button
                          type="button"
                          className={`flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                            right ? 'ml-auto justify-end' : ''
                          }`}
                          onClick={header.column.getToggleSortingHandler()}
                          aria-label={`按${String(header.column.columnDef.header ?? header.id)}排序`}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === 'asc' && <ArrowUp className="size-3" aria-hidden="true" />}
                          {sorted === 'desc' && <ArrowDown className="size-3" aria-hidden="true" />}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 6 }).map((_, rowIndex) => (
                <TableRow key={rowIndex}>
                  {columns.map((_, columnIndex) => (
                    <TableCell key={columnIndex}>
                      <Skeleton className="h-4 w-3/4" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : error ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={table.getVisibleLeafColumns().length} className="p-0">
                  <ErrorState message={error} onRetry={onRetry} className="py-10" />
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={table.getVisibleLeafColumns().length} className="p-0">
                  <EmptyState
                    title={emptyLabel}
                    hint={emptyHint}
                    action={emptyAction}
                    className="py-10"
                  />
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  tabIndex={onRowClick ? 0 : undefined}
                  role={onRowClick ? 'button' : undefined}
                  aria-label={onRowClick ? '打开记录详情' : undefined}
                  className={
                    onRowClick
                      ? 'cursor-pointer focus-visible:bg-muted/60 focus-visible:outline-none'
                      : undefined
                  }
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onRowClick(row.original);
                          }
                        }
                      : undefined
                  }
                >
                  {row.getVisibleCells().map((cell) => {
                    const right = isRightAligned(cell.column.columnDef.meta);
                    return (
                      <TableCell
                        key={cell.id}
                        className={`${DENSITY_CELL[density]} ${right ? 'text-right tabular-nums' : ''}`}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          共 {total} 条记录{density === 'compact' ? ' · 紧凑视图' : ''}
        </span>
        <div className="flex items-center gap-2">
          <span>
            第 {page} / {pageCount} 页
          </span>
          <Button
            variant="outline"
            size="sm"
            className="size-8 p-0"
            aria-label="上一页"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-8 p-0"
            aria-label="下一页"
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
