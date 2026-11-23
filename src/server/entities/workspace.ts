import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

/** 工作区（最小多租户单元）：业务数据全部挂在 workspaceId 下。 */
@Entity('workspaces')
export class Workspace {
  @PrimaryColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  name: string;

  @Index({ unique: true })
  @Column({ type: 'text' })
  slug: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
