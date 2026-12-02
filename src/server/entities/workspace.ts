import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
import { DEFAULT_WORKSPACE_TIME_ZONE } from '../domain/workspace-clock';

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

  @Column({ type: 'text', default: DEFAULT_WORKSPACE_TIME_ZONE })
  timeZone: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
