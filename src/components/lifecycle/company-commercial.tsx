'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { Button } from '@/components/ui/button';
import { api, buildQuery } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { CommercialAmounts, SaleSummary, type AccountCommercial } from './commercial-panel';
import { LifecycleSection } from './delivery-panel';

export function CompanyCommercial({ id }: { id: string }) {
  const [asOf, setAsOf] = useState('');
  const query = useQuery({
    queryKey: queryKeys.contracts.account(id, asOf),
    queryFn: ({ signal }) => api<AccountCommercial>(
      `/contracts/company/${encodeURIComponent(id)}/commercial${buildQuery({ asOf })}`, { signal },
    ),
    retry: false,
  });
  if (query.isPending) return <PageLoading title="续约与扩容" />;

  return (
    <PageContainer>
      <PageHeader title="续约与扩容" description={query.data?.company.name} actions={
        <>
          <Button asChild variant="outline"><Link href={`/companies?record=${encodeURIComponent(id)}`}>回到公司</Link></Button>
          <Button asChild variant="outline"><Link href={`/contracts?companyId=${encodeURIComponent(id)}`}>相关合同</Link></Button>
        </>
      } />
      {query.isError
        ? <ErrorState title="续约与扩容加载失败" message={query.error.message} onRetry={() => void query.refetch()} />
        : <>
          <LifecycleSection title="客户年费">
            <CommercialAmounts detail={query.data} asOf={asOf} onChange={setAsOf} />
          </LifecycleSection>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {query.data.sales.map((sale) => (
              <LifecycleSection key={sale.id} title={sale.opportunityName}>
                <SaleSummary sale={sale} asOf={query.data.asOf} />
              </LifecycleSection>
            ))}
          </div>
          {!query.data.sales.length && <p className="text-sm text-muted-foreground">该客户暂无续约或扩容商机。</p>}
        </>}
    </PageContainer>
  );
}
