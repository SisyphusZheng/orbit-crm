import type { LeadStatus } from '@/server/domain/lead';

type LeadUser = { id: string; name: string | null; email: string };

export interface LeadSummary {
  id: string;
  title: string;
  channel: string;
  sourceReference: string;
  companyName: string | null;
  owner: LeadUser | null;
  ownerId: string | null;
  opportunity: { id: string; name: string } | null;
  createdAt: string;
  status: LeadStatus;
  reviewOn: string | null;
}

export interface LeadDetail extends LeadSummary {
  sourceExcerpt: string;
  contactName: string | null;
  assignedBy: LeadUser | null;
  assignedAt: string | null;
  convertedAt: string | null;
  canClaim: boolean;
  canTransfer: boolean;
  canConvert: boolean;
  canChangeDisposition: boolean;
  discardReason: string | null;
}
