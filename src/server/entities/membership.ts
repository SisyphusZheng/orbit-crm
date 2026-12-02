import { Check, Column, CreateDateColumn, Entity, Index, PrimaryColumn, Unique } from 'typeorm';
import type { WorkspaceRole } from '../domain/workspace-constants';

/**
 * 工作区成员关系：userId（profiles.id）× workspaceId 唯一。
 * 角色只有 owner/admin/member 三档（DB 侧由迁移里的 CHECK 约束兜底）。
 */
@Entity('memberships')
@Unique('UQ_memberships_user_workspace', ['userId', 'workspaceId'])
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

  @Column({ type: 'timestamptz', nullable: true })
  disabledAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
