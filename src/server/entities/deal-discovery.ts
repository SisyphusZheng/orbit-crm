import { Check, Column, Entity, ForeignKey, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { PilotMode, PilotResult } from '../domain/deal-discovery';
import { Opportunity } from './opportunity';

@Entity('deal_discovery')
@ForeignKey(() => Opportunity, ['workspaceId', 'opportunityId'], ['workspaceId', 'id'], {
  name: 'FK_deal_discovery_workspace_opportunity', onDelete: 'CASCADE',
})
@Check('CHK_deal_discovery_source', `
  (requirement IS NULL AND "sourceReference" IS NULL AND "sourceExcerpt" IS NULL)
  OR (requirement IS NOT NULL AND "sourceReference" IS NOT NULL AND "sourceExcerpt" IS NOT NULL)
`)
@Check('CHK_deal_discovery_pilot', `
  ("pilotMode" = 'undecided' AND "pilotReason" IS NULL AND "pilotApprovedById" IS NULL AND
    "pilotScope" IS NULL AND "pilotCriteria" IS NULL AND "pilotResult" IS NULL)
  OR ("pilotMode" = 'required' AND "pilotScope" IS NOT NULL AND "pilotCriteria" IS NOT NULL
    AND "pilotResult" IS NOT NULL AND "pilotResult" IN ('pending', 'passed', 'failed')
    AND "pilotReason" IS NULL AND "pilotApprovedById" IS NULL)
  OR ("pilotMode" IN ('waived', 'exception') AND "pilotReason" IS NOT NULL AND "pilotApprovedById" IS NOT NULL
    AND "pilotScope" IS NULL AND "pilotCriteria" IS NULL AND "pilotResult" IS NULL)
`)
export class DealDiscovery {
  @PrimaryColumn({ type: 'uuid' })
  workspaceId: string;

  @PrimaryColumn({ type: 'uuid' })
  opportunityId: string;

  @Column({ type: 'text', nullable: true })
  requirement: string | null;

  @Column({ type: 'text', nullable: true })
  sourceReference: string | null;

  @Column({ type: 'text', nullable: true })
  sourceExcerpt: string | null;

  @Column({ type: 'text', nullable: true })
  nextDecision: string | null;

  @Column({ type: 'date', nullable: true })
  nextDecisionOn: string | null;

  @Column({ type: 'text', default: 'undecided' })
  pilotMode: PilotMode;

  @Column({ type: 'text', nullable: true })
  pilotScope: string | null;

  @Column({ type: 'text', nullable: true })
  pilotCriteria: string | null;

  @Column({ type: 'text', nullable: true })
  pilotResult: PilotResult | null;

  @Column({ type: 'text', nullable: true })
  pilotReason: string | null;

  @Column({ type: 'uuid', nullable: true })
  pilotApprovedById: string | null;

  @Column({ type: 'uuid' })
  updatedById: string;

  @Column({ type: 'integer', default: 1 })
  revision: number;

  @UpdateDateColumn()
  updatedAt: Date;
}
