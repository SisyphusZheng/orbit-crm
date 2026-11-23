import { cn } from 'cn';

/**
 * 页面容器：统一 5 个业务页面的宽度、内边距与纵向节奏。
 *
 * 为什么固定 max-w-6xl：侧边栏 240px 时，1440 视口下主区 1200px，
 * max-w-6xl(1152) + p-6 让内容左缘稳定在 288px；若某页改成 max-w-full
 * 或 max-w-3xl，左缘会分别漂移到 264 / 居中位置，切页时内容会“横跳”。
 * 需要更窄的阅读宽度时，在容器内部再套 max-w-*（保持左对齐），不要改容器。
 */
export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mx-auto w-full max-w-6xl space-y-5 p-6', className)}>{children}</div>
  );
}
