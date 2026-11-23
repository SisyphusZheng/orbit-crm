import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { TargetType } from './note';

/**
 * 时间线统一事件流：任何实体变更都由 Service 层落一条 activity，
 * 记录详情页时间线 = 该实体全部事件按时间归并，无需聚合多表。
 */
export type ActivityType =
  | 'created'
  | 'updated'
  | 'deleted'
  | 'stage_changed'
  | 'note_added'
  | 'task_created'
  | 'task_completed'
  | 'email_sent'
  | 'email_received';

@Entity('activities')
@Index(['targetType', 'targetId', 'createdAt'])
export class Activity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  targetType: TargetType;

  @Index()
  @Column({ type: 'uuid' })
  targetId: string;

  @Column({ type: 'text' })
  type: ActivityType;

  /** 人类可读摘要，如「阶段从 Lead → Proposal」「新增备注」 */
  @Column({ type: 'text' })
  title: string;

  /** 结构化补充（变更字段、旧值/新值等），便于前端渲染不同事件样式 */
  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  actorId: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
