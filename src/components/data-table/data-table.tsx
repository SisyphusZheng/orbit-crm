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
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCcw,
  Rows2,
  Rows3,
  Search,
  Table2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

declare module '@tanstack/react-table' {
  // 列级视图元数据：数值列右对齐、表头类型图标、名称列限宽截断。
  // 泛型参数由上游 ColumnMeta 接口定义，此处无法省略，故对 unused-vars 局部豁免。
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: 'left' | 'right';
    icon?: LucideIcon;
    /** 追加到单元格的样式（如 max-w-[20rem] 配合名称列 truncate） */
    cellClassName?: string;
  }
}

interface ColumnMetaView {
  align?: 'left' | 'right';
  icon?: LucideIcon;
  cellClassName?: string;
}

const getMeta = (meta: unknown) => meta as ColumnMetaView | undefined;
const isRightAligned = (meta: unknown) => getMeta(meta)?.align === 'right';

type Density = 'comfortable' | 'compact';

const DENSITY_CELL: Record<Density, string> = {
  comfortable: 'py-3',
  compact: 'py-1.5',
};

const TOOLBAR_BUTTON =
  'inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none';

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
  /** 视图选择器名称：传「公司」→「全部公司」 */
  entityLabel?: string;
  /** 表尾「+ 新增」入口：点击走页面现有的新建 dialog */
  onCreate?: () => void;
  createLabel?: string;
  emptyLabel?: string;
  emptyHint?: string;
  emptyAction?: React.ReactNode;
}

/**
 * 通用数据表格（Twenty 列表式工具条）：
 * 服务端分页 + 服务端排序 + 搜索 + 列显隐 + 行密度。
 *
 * 服务端契约：排序只认白名单字段（列的 accessorKey 必须与 API sortBy 一致）；
 * 列显隐与密度是纯前端视图偏好（不持久化，刷新回默认）。
 * 筛选入口暂以「显示列」承载，字段级筛选等 API 开放后再补。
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
  entityLabel,
  onCreate,
  createLabel,
  emptyLabel = '暂无数据',
  emptyHint,
  emptyAction,
}: DataTableProps<T>) {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [density, setDensity] = useState<Density>('comfortable');

  // TanStack Table 自带的表格实例天然无法被 React Compiler 安全 memo，
  // 这是库的已知限制；组件本身以受控状态驱动，不需要编译器接管。
  // eslint-disable-next-line react-hooks/incompatible-library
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
  const rows = table.getRowModel().rows;
  const visibleLeafColumns = table.getVisibleLeafColumns();
  const viewLabel = entityLabel ? `全部${entityLabel}` : '全部记录';
  const currentSort = sorting[0];

  // 列显隐只暴露「有可见文本表头」的列，操作列（无表头）不参与
  const toggleableColumns = table
    .getAllLeafColumns()
    .filter((column) => column.id !== 'actions' && typeof column.columnDef.header === 'string');
  const sortableColumns = toggleableColumns.filter((column) => column.getCanSort());

  const hasRows = rows.length > 0;
  const showAddRow = Boolean(onCreate) && !isLoading && !error && hasRows;

  // 「已填 X%」只统计当前页可见标量字段（关系列无 accessor，不计入分母）
  const fillRate = (() => {
    const scalarColumns = visibleLeafColumns.filter((column) => {
      const def = column.columnDef;
      return (
        column.id !== 'actions' && ('accessorKey' in def || 'accessorFn' in def)
      );
    });
    if (!hasRows || scalarColumns.length === 0) return null;

    let totalCells = 0;
    let filledCells = 0;
    for (const row of rows) {
      for (const column of scalarColumns) {
        totalCells += 1;
        const value = row.getValue(column.id);
        if (value !== null && value !== undefined && value !== '') filledCells += 1;
      }
    }
    return totalCells === 0 ? null : Math.round((filledCells / totalCells) * 100);
  })();

  function applySort(columnId: string) {
    const desc = currentSort?.id === columnId ? !currentSort.desc : false;
    onSortingChange([{ id: columnId, desc }]);
  }

  function resetView() {
    setDensity('comfortable');
    setColumnVisibility({});
  }

  function renderColumnVisibilityItems() {
    return toggleableColumns.map((column) => (
      <DropdownMenuCheckboxItem
        key={column.id}
        className="text-sm"
        checked={column.getIsVisible()}
        onCheckedChange={(value) => column.toggleVisibility(Boolean(value))}
        onSelect={(event) => event.preventDefault()}
      >
        {String(column.columnDef.header)}
      </DropdownMenuCheckboxItem>
    ));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {/* 视图选择器：纯展示 + 下拉占位（保存视图等能力待 API） */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`切换视图（当前：${viewLabel}，共 ${total} 条）`}
                className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Table2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="whitespace-nowrap">{viewLabel}</span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">{total}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
                视图
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={(event) => event.preventDefault()} className="gap-2">
                <Check className="size-3.5" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{viewLabel}</span>
                <span className="text-xs text-muted-foreground">{total}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled>保存为新视图（即将支持）</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* 搜索收进工具条，弱化为无边框输入；不再占一整行 */}
          {onSearchChange ? (
            <div className="relative w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search ?? ''}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                title={searchPlaceholder}
                className="h-8 rounded-md border-transparent bg-transparent pr-7 pl-7 text-sm shadow-none hover:bg-accent/50 focus-visible:border-input focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-transparent dark:hover:bg-accent/50"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => onSearchChange('')}
                  className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={TOOLBAR_BUTTON}>
                筛选
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
                显示列
              </DropdownMenuLabel>
              {renderColumnVisibilityItems()}
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled>字段筛选（即将支持）</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={TOOLBAR_BUTTON}>
                排序
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
                排序字段
              </DropdownMenuLabel>
              {sortableColumns.map((column) => {
                const active = currentSort?.id === column.id;
                return (
                  <DropdownMenuItem
                    key={column.id}
                    className="gap-2"
                    onSelect={() => applySort(column.id)}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {String(column.columnDef.header)}
                    </span>
                    {active ? (
                      currentSort.desc ? (
                        <ArrowDown className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowUp className="size-3.5" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="size-3.5 text-muted-foreground/50" aria-hidden="true" />
                    )}
                  </DropdownMenuItem>
                );
              })}
              {currentSort ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="gap-2" onSelect={() => onSortingChange([])}>
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    恢复默认排序
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={TOOLBAR_BUTTON}>
                选项
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
                行密度
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={density}
                onValueChange={(value) => setDensity(value as Density)}
              >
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
              <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
                显示列
              </DropdownMenuLabel>
              {renderColumnVisibilityItems()}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="gap-2" onSelect={resetView}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                恢复默认视图
              </DropdownMenuItem>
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
                  const Icon = getMeta(header.column.columnDef.meta)?.icon;
                  const label = (
                    <span className={`flex items-center gap-1.5${right ? ' justify-end' : ''}`}>
                      {Icon ? (
                        <Icon
                          className="size-3.5 shrink-0 text-muted-foreground/70"
                          aria-hidden="true"
                        />
                      ) : null}
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </span>
                  );
                  return (
                    <TableHead
                      key={header.id}
                      aria-sort={ariaSort}
                      className={right ? 'text-right' : undefined}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          className={`flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none ${
                            right ? 'ml-auto justify-end' : ''
                          }`}
                          onClick={header.column.getToggleSortingHandler()}
                          aria-label={`按${String(header.column.columnDef.header ?? header.id)}排序`}
                        >
                          {label}
                          {sorted === 'asc' && <ArrowUp className="size-3" aria-hidden="true" />}
                          {sorted === 'desc' && <ArrowDown className="size-3" aria-hidden="true" />}
                        </button>
                      ) : (
                        label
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
                  {visibleLeafColumns.map((column) => (
                    <TableCell key={column.id}>
                      <Skeleton className="h-4 w-3/4" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : error ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={visibleLeafColumns.length} className="p-0">
                  <ErrorState message={error} onRetry={onRetry} className="py-10" />
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={visibleLeafColumns.length} className="p-0">
                  <EmptyState
                    title={emptyLabel}
                    hint={emptyHint}
                    action={emptyAction}
                    className="py-10"
                  />
                </TableCell>
              </TableRow>
            ) : (
              <>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    tabIndex={onRowClick ? 0 : undefined}
                    role={onRowClick ? 'button' : undefined}
                    aria-label={onRowClick ? '打开记录详情' : undefined}
                    className={`group/row ${
                      onRowClick
                        ? 'cursor-pointer focus-visible:bg-muted/60 focus-visible:outline-none'
                        : ''
                    }`}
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
                      const meta = getMeta(cell.column.columnDef.meta);
                      const right = meta?.align === 'right';
                      return (
                        <TableCell
                          key={cell.id}
                          className={`${DENSITY_CELL[density]} ${
                            right ? 'text-right tabular-nums' : ''
                          } ${meta?.cellClassName ?? ''}`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
                {showAddRow ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={visibleLeafColumns.length} className="p-0">
                      <button
                        type="button"
                        onClick={onCreate}
                        className="flex h-11 w-full items-center gap-2 px-3 text-sm text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:bg-accent/40 focus-visible:outline-none"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        {createLabel ?? '新增'}
                      </button>
                    </TableCell>
                  </TableRow>
                ) : null}
              </>
            )}
          </TableBody>
        </Table>

        {/* 聚合条：Twenty 的 Calculate / Count / Empty 行（当前只做条数与填充率） */}
        {!isLoading && !error ? (
          <div className="flex items-center gap-3 border-t border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  统计
                  <ChevronDown className="size-3" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuLabel className="text-xs text-muted-foreground-weak">
                  统计
                </DropdownMenuLabel>
                <DropdownMenuItem className="gap-2" onSelect={(event) => event.preventDefault()}>
                  <Check className="size-3.5" aria-hidden="true" />
                  共 {total} 条
                </DropdownMenuItem>
                <DropdownMenuItem disabled>空值统计（即将支持）</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <span className="min-w-0 flex-1 truncate text-center">
              共 <span className="font-medium text-foreground">{total}</span> 条记录
            </span>

            <span
              className="shrink-0"
              title="按当前页可见标量字段计算，关系列不计入分母"
            >
              {fillRate === null ? '已填 —' : `已填 ${fillRate}%`}
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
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
  );
}
