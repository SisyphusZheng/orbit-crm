/**
 * shadcn/ui CLI 约定的工具函数入口。
 *
 * 本项目采用 shadcn 官方新一代 `cn`（class merge 引擎，替代 clsx + tailwind-merge），
 * 组件内部统一 `import { cn } from 'cn'`；此处仅做再导出，保证
 * `components.json` 的 `aliases.utils = @/lib/utils` 对 `npx shadcn add` 仍然有效。
 */
export { cn } from 'cn';
