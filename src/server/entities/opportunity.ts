import {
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
import type { LostReason } from '../domain/lost-reasons';
import { Company } from './company';
import { Membership } from './membership';
import { Person } from './person';
import { PipelineStage } from './pipeline-stage';
import { Profile } from './profile';

@Entity('opportunities')
@Unique('UQ_opportunities_workspace_id_company', ['workspaceId', 'id', 'companyId'])
@Unique('UQ_opportunities_workspace_id', ['workspaceId', 'id'])
@Index('IDX_opportunities_workspace_owner', ['ownerId', 'workspaceId'])
@ForeignKey(() => Membership, ['ownerId', 'workspaceId'], ['userId', 'workspaceId'], {
  name: 'FK_opportunities_workspace_owner',
})
// 公司/联系人被删除时，先由单列外键清空关联 ID，再检查工作区。
@ForeignKey(() => Company, ['workspaceId', 'companyId'], ['workspaceId', 'id'], {
  name: 'FK_opportunities_workspace_company',
  onDelete: 'NO ACTION',
  deferrable: 'INITIALLY DEFERRED',
})
@ForeignKey(() => Person, ['workspaceId', 'contactId'], ['workspaceId', 'id'], {
  name: 'FK_opportunities_workspace_contact',
  onDelete: 'NO ACTION',
  deferrable: 'INITIALLY DEFERRED',
})
@ForeignKey(() => PipelineStage, ['workspaceId', 'stageId'], ['workspaceId', 'id'], {
  name: 'FK_opportunities_workspace_stage',
  onDelete: 'RESTRICT',
})
export class Opportunity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  name: string;

  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    // pg 驱动将 numeric 返回为 string，统一转 number 供前端使用
    transformer: { to: (v: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) },
  })
  amount: number | null;

  @Index()
  @Column({ type: 'uuid' })
  stageId: string;

  @ManyToOne(() => PipelineStage, (stage) => stage.opportunities, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'stageId' })
  stage: PipelineStage;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  companyId: string | null;

  @ManyToOne(() => Company, (company) => company.opportunities, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'companyId' })
  company: Company | null;

  @Index('IDX_opportunities_contactId')
  @Column({ type: 'uuid', nullable: true })
  contactId: string | null;

  @ManyToOne(() => Person, (person) => person.opportunities, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'contactId' })
  contact: Person | null;

  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  @ManyToOne(() => Profile, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'ownerId' })
  owner: Profile | null;

  @Column({ type: 'date', nullable: true, transformer: { to: (v: string | null) => v, from: (v: string | null) => v } })
  expectedCloseDate: string | null;

  /** 进入当前阶段的时间（看板停留时长 / avgStageDays 数据源） */
  @Column({ type: 'timestamptz', nullable: true })
  stageEnteredAt: Date | null;

  /** 进入 Won/Lost 终态的时间；回到进行中阶段时清空 */
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  /** 输单原因（文本枚举 price|competitor|no_budget|no_decision|other），仅 Lost 阶段有值 */
  @Column({ type: 'text', nullable: true })
  lostReason: LostReason | null;

  @Column({ type: 'jsonb', nullable: true })
  customFields: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
