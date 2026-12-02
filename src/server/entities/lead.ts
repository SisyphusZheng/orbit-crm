import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Membership } from './membership';
import { Opportunity } from './opportunity';
import { Profile } from './profile';
import { Workspace } from './workspace';

@Entity('leads')
@Unique('UQ_leads_workspace_source', ['workspaceId', 'channel', 'sourceReference'])
@Unique('UQ_leads_opportunity', ['opportunityId'])
@Index('IDX_leads_workspace_created', ['workspaceId', 'createdAt', 'id'])
@Index('IDX_leads_workspace_owner', ['ownerId', 'workspaceId'])
@Index('IDX_leads_created_by', ['createdById'])
@Index('IDX_leads_assigned_by', ['assignedById'])
@ForeignKey(() => Workspace, ['workspaceId'], ['id'], { name: 'FK_leads_workspace', onDelete: 'CASCADE' })
@ForeignKey(() => Membership, ['ownerId', 'workspaceId'], ['userId', 'workspaceId'], { name: 'FK_leads_workspace_owner' })
@ForeignKey(() => Profile, ['createdById'], ['id'], { name: 'FK_leads_created_by', onDelete: 'SET NULL' })
@ForeignKey(() => Profile, ['assignedById'], ['id'], { name: 'FK_leads_assigned_by', onDelete: 'SET NULL' })
@ForeignKey(() => Opportunity, ['workspaceId', 'opportunityId'], ['workspaceId', 'id'], { name: 'FK_leads_workspace_opportunity' })
@Check('CHK_leads_conversion', '("opportunityId" IS NULL) = ("convertedAt" IS NULL)')
@Check('CHK_leads_disposition', 'num_nonnulls("reviewOn", "discardReason", "opportunityId") <= 1')
export class Lead {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  title: string;

  @Column({ type: 'text' })
  channel: string;

  @Column({ type: 'text' })
  sourceReference: string;

  @Column({ type: 'text' })
  sourceExcerpt: string;

  @Column({ type: 'text', nullable: true })
  companyName: string | null;

  @Column({ type: 'text', nullable: true })
  contactName: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  @ManyToOne(() => Profile, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'ownerId' })
  owner: Profile | null;

  @Column({ type: 'uuid', nullable: true })
  assignedById: string | null;

  @ManyToOne(() => Profile, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'assignedById' })
  assignedBy: Profile | null;

  @Column({ type: 'timestamptz', nullable: true })
  assignedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  opportunityId: string | null;

  @ManyToOne(() => Opportunity, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'opportunityId' })
  opportunity: Opportunity | null;

  @Column({ type: 'timestamptz', nullable: true })
  convertedAt: Date | null;

  @Column({ type: 'date', nullable: true })
  reviewOn: string | null;

  @Column({ type: 'text', nullable: true })
  discardReason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
