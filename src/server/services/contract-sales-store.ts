import { rawQuery, repository, type DbExecutor } from '../db/executor';
import type { LifecycleActor } from '../domain/lifecycle';
import { PipelineStage } from '../entities/pipeline-stage';
import { AppError } from '../errors';

export interface ContractSale {
  id: string;
  originalContractId: string;
  originalName: string;
  companyId: string;
  opportunityId: string;
  opportunityName: string;
  successorContractId: string | null;
  successorAnnualFee: string | null;
  successorStartsOn: string | null;
  successorEndsOn: string | null;
  successorSignedOn: string | null;
  kind: 'renewal' | 'expansion';
  cycleEndsOn: string;
  originalAnnualFee: string;
  site: string | null;
  scope: string;
  amount: string | null;
  expectedCloseDate: string | null;
  createdBy: LifecycleActor;
  declinedOn: string | null;
  declineEvidence: string | null;
  declinedBy: LifecycleActor | null;
}

export function readContractSales(db: DbExecutor, workspaceId: string, companyId: string) {
  return rawQuery<ContractSale[]>(db, `
    SELECT s.id, s."originalContractId", original.name AS "originalName", s."companyId",
           s."opportunityId", o.name AS "opportunityName", s."successorContractId",
           successor."annualFee" AS "successorAnnualFee", successor."startsOn"::text AS "successorStartsOn",
           successor."endsOn"::text AS "successorEndsOn", successor."signedOn"::text AS "successorSignedOn",
           s.kind, s."cycleEndsOn"::text, s."originalAnnualFee", s.site, s.scope, o.amount,
           o."expectedCloseDate"::text, s."createdBy", s."declinedOn"::text, s."declineEvidence", s."declinedBy"
    FROM public.contract_sales s
    JOIN public.contracts original ON original."workspaceId" = s."workspaceId" AND original.id = s."originalContractId"
    JOIN public.opportunities o ON o."workspaceId" = s."workspaceId" AND o.id = s."opportunityId"
    LEFT JOIN public.contracts successor ON successor."workspaceId" = s."workspaceId" AND successor.id = s."successorContractId"
    WHERE s."workspaceId" = $1 AND s."companyId" = $2
    ORDER BY s."createdAt" DESC, s.id
  `, [workspaceId, companyId]);
}

interface SalesLink {
  id: string;
  kind: ContractSale['kind'];
  originalContractId: string;
  originalAnnualFee: string;
  successorContractId: string | null;
  declinedOn: string | null;
}

export async function salesLinkForOpportunity(db: DbExecutor, workspaceId: string, opportunityId: string | null) {
  if (!opportunityId) return null;
  const [sale] = await rawQuery<SalesLink[]>(db, `
    SELECT id, kind, "originalContractId", "originalAnnualFee", "successorContractId", "declinedOn"::text
    FROM public.contract_sales WHERE "workspaceId" = $1 AND "opportunityId" = $2
  `, [workspaceId, opportunityId]);
  return sale ?? null;
}

export async function salesPipelineStage(db: DbExecutor, workspaceId: string, state: 'open' | 'won' | 'lost') {
  const stage = await repository(db, PipelineStage).findOne({
    where: { workspaceId, isWon: state === 'won', isLost: state === 'lost' },
    order: { position: 'ASC', id: 'ASC' },
  });
  if (!stage) throw new AppError(409, '该工作区缺少所需的商机阶段');
  return stage.id;
}
