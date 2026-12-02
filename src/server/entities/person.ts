import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Company } from './company';
import { Opportunity } from './opportunity';

@Entity('people')
@Unique('UQ_people_workspace_id', ['workspaceId', 'id'])
// 保留现有单列外键的 SET NULL，待删除动作清空 companyId 后再检查工作区。
@ForeignKey(() => Company, ['workspaceId', 'companyId'], ['workspaceId', 'id'], {
  name: 'FK_people_workspace_company',
  onDelete: 'NO ACTION',
  deferrable: 'INITIALLY DEFERRED',
})
export class Person {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  firstName: string;

  @Column({ type: 'text', nullable: true })
  lastName: string;

  @Column({ type: 'text', nullable: true })
  email: string;

  @Column({ type: 'text', nullable: true })
  phone: string;

  @Column({ type: 'text', nullable: true })
  jobTitle: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  companyId: string | null;

  @ManyToOne(() => Company, (company) => company.people, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'companyId' })
  company: Company | null;

  @OneToMany(() => Opportunity, (opportunity) => opportunity.contact)
  opportunities: Opportunity[];

  @Column({ type: 'jsonb', nullable: true })
  customFields: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
