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
import { Company } from './company';
import { Opportunity } from './opportunity';
import { Profile } from './profile';
import { Workspace } from './workspace';

@Entity('contracts')
@Unique('UQ_contracts_workspace_number', ['workspaceId', 'number'])
@Index('IDX_contracts_workspace_created', ['workspaceId', 'createdAt', 'id'])
@Index('IDX_contracts_workspace_company', ['workspaceId', 'companyId'])
@Index('IDX_contracts_workspace_opportunity', ['workspaceId', 'opportunityId', 'companyId'])
@Index('IDX_contracts_signed_by', ['signedById'])
@ForeignKey(() => Workspace, ['workspaceId'], ['id'], { name: 'FK_contracts_workspace', onDelete: 'CASCADE' })
@ForeignKey(() => Company, ['workspaceId', 'companyId'], ['workspaceId', 'id'], {
  name: 'FK_contracts_workspace_company',
  deferrable: 'INITIALLY IMMEDIATE',
})
@ForeignKey(() => Opportunity, ['workspaceId', 'opportunityId', 'companyId'], ['workspaceId', 'id', 'companyId'], {
  name: 'FK_contracts_workspace_opportunity_company',
  deferrable: 'INITIALLY IMMEDIATE',
})
@ForeignKey(() => Profile, ['signedById'], ['id'], { name: 'FK_contracts_signed_by', onDelete: 'SET NULL' })
@Check('CHK_contracts_annual_fee', '"annualFee" >= 0 AND "annualFee" <= 9999999999.99')
@Check('CHK_contracts_dates', '"startsOn" <= "endsOn"')
@Check('CHK_contracts_signing', `
  ("signedOn" IS NULL AND "signingEvidence" IS NULL AND "signedById" IS NULL)
  OR ("signedOn" IS NOT NULL AND "signingEvidence" IS NOT NULL AND btrim("signingEvidence") <> ''
      AND "annualFee" IS NOT NULL AND "startsOn" IS NOT NULL AND "endsOn" IS NOT NULL
      AND scope IS NOT NULL AND btrim(scope) <> '')
`)
export class Contract {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'uuid' })
  companyId: string;

  @ManyToOne(() => Company, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'companyId' })
  company: Company;

  @Column({ type: 'uuid', nullable: true })
  opportunityId: string | null;

  @ManyToOne(() => Opportunity, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'opportunityId' })
  opportunity: Opportunity | null;

  @Column({ type: 'text' })
  number: string;

  @Column({ type: 'text' })
  name: string;

  /** 人民币元每年，保留 PostgreSQL numeric 的精确小数字符串。 */
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  annualFee: string | null;

  @Column({ type: 'date', nullable: true })
  startsOn: string | null;

  @Column({ type: 'date', nullable: true })
  endsOn: string | null;

  @Column({ type: 'text', nullable: true })
  scope: string | null;

  @Column({ type: 'date', nullable: true })
  signedOn: string | null;

  @Column({ type: 'text', nullable: true })
  signingEvidence: string | null;

  @Column({ type: 'uuid', nullable: true })
  signedById: string | null;

  @Column({ type: 'integer', default: 1 })
  revision: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
