import { cn } from 'cn';

export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mx-auto w-full max-w-[90rem] space-y-6 px-4 py-5 sm:px-7 sm:py-7 xl:px-10', className)}>{children}</div>
  );
}
