'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ErrorState } from '@/components/common/error-state';
import { ContractStatusBadge, formatContractFee } from '@/components/contracts/contract-record';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoading } from '@/components/layout/page-loading';
import { RecordLinkChip } from '@/components/records/record-links';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { lifecyclePath } from './action-form';
import { CommercialPanel } from './commercial-panel';
import { OperationsPanel } from './operations-panel';
import { DeliveryPanel, Readouts, type DeliveryDetail } from './delivery-panel';

export function ContractLifecycle({ id }: { id: string }) {
  const query = useQuery({
    queryKey: queryKeys.contracts.lifecycle(id),
    queryFn: ({ signal }) => api<DeliveryDetail>(lifecyclePath(id), { signal }),
    retry: false,
  });

  if (query.isPending) return <PageLoading title="客户履约" />;

  return (
    <PageContainer>
      <PageHeader title="客户履约" description={query.data?.contract.name}
        actions={<Button asChild variant="outline"><Link href={`/contracts?record=${encodeURIComponent(id)}`}>回到合同</Link></Button>} />
      {query.isError ? (
        <ErrorState title="客户履约加载失败" message={query.error.message} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Readouts items={[
            ['客户公司', <RecordLinkChip key="company" targetType="company" id={query.data.contract.company.id}>{query.data.contract.company.name}</RecordLinkChip>],
            ['原合同', <ContractStatusBadge key="status" status={query.data.contract.status} />],
            ['合同年费', formatContractFee(query.data.contract.annualFee)],
            ['合同到期日', formatDate(query.data.contract.endsOn)],
            ['已签合同范围', query.data.contract.scope ?? '—'],
            ['签署依据', query.data.contract.signingEvidence ?? '—'],
          ]} />
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <div className="min-w-0 space-y-5">
              <DeliveryPanel id={id} detail={query.data} />
              <OperationsPanel id={id} />
            </div>
            <CommercialPanel id={id} />
          </div>
        </>
      )}
    </PageContainer>
  );
}
