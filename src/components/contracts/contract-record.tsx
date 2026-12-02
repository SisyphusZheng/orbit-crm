import { StatusBadge } from '@/components/common/status-badge';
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
  canSign: boolean;
}

const feeFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });

export function formatContractFee(fee: string | null) {
  return fee === null ? '—' : feeFormat.format(Number(fee));
}

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  return (
    <StatusBadge variant={status === 'active' ? 'secondary' : 'outline'} label={CONTRACT_STATUS_LABELS[status]} />
  );
}
