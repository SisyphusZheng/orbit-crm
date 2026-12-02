import {
  Index,
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Person } from './person';
import { Opportunity } from './opportunity';

@Entity('companies')
@Unique('UQ_companies_workspace_id', ['workspaceId', 'id'])
export class Company {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text', nullable: true })
  domain: string;

  @Column({ type: 'text', nullable: true })
  industry: string;

  @Column({ type: 'text', nullable: true })
  phone: string;

  @Column({ type: 'text', nullable: true })
  website: string;

  @Column({ type: 'text', nullable: true })
  address: string;

  @Column({ type: 'int', nullable: true })
  employees: number;

  /** P2 弹性字段预留（Attio 式演进路径）：第一版固定列，扩展字段先落 JSONB */
  @Column({ type: 'jsonb', nullable: true })
  customFields: Record<string, unknown> | null;

  @OneToMany(() => Person, (person) => person.company)
  people: Person[];

  @OneToMany(() => Opportunity, (opportunity) => opportunity.company)
  opportunities: Opportunity[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
