import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';
import type { TargetType } from './note';

/** 侧边栏收藏（Twenty 同款）：用户 + 目标记录，唯一约束防重复 */
@Entity('favorites')
@Index(['userId', 'targetType', 'targetId'], { unique: true })
export class Favorite {
  @PrimaryColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Index()
  @Column({ type: 'text' })
  userId: string;

  @Column({ type: 'text' })
  targetType: TargetType;

  @Column({ type: 'uuid' })
  targetId: string;

  @CreateDateColumn()
  createdAt: Date;
}
