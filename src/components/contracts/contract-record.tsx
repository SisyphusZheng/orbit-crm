import type { getTermApproval } from '@/server/services/contract-approval.service';
import { Badge } from '@/components/ui/badge';
import { CONTRACT_STATUS_LABELS, type ContractStatus } from '@/server/domain/contract';

export interface ContractLink {
  id: string;
  name: string;
}

export interface ContractSummary {
  id: string;
  number: string;
  name: string;
  company: ContractLink;
  opportunity: ContractLink | null;
  annualFee: string | null;
  startsOn: string | null;
  endsOn: string | null;
  createdAt: string;
  status: ContractStatus;
}

export interface ContractDetail extends ContractSummary {
  scope: string | null;
  signedOn: string | null;
  signingEvidence: string | null;
  revision: number;
  today: string;
  canSign: boolean;
  canApproveTerms: boolean;
  approval: Awaited<ReturnType<typeof getTermApproval>>;
  saleDeclined: boolean;
  originalContractId: string | null;
}

const feeFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });

export function formatContractFee(fee: string | null) {
  return fee === null ? '—' : feeFormat.format(Number(fee));
}

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  return (
    <Badge variant={status === 'active' ? 'secondary' : 'outline'}>{CONTRACT_STATUS_LABELS[status]}</Badge>
  );
}
