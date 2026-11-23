import { Check, Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
import type { WorkspaceRole } from '../domain/workspace-constants';

/**
 * 工作区成员关系：userId（profiles.id）× workspaceId 唯一。
 * 角色只有 owner/admin/member 三档（DB 侧由迁移里的 CHECK 约束兜底）。
 */
@Entity('memberships')
@Index(['userId', 'workspaceId'], { unique: true })
@Check('CHK_memberships_role', `"role" IN ('owner', 'admin', 'member')`)
export class Membership {
  @PrimaryColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'text' })
  role: WorkspaceRole;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
