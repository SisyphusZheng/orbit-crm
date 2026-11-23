import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { TargetType } from './note';

/**
 * 邮件往来记录（出站 Resend / 入站 Cloudflare Email Worker）：
 * 多态挂载同 note/task；status 记录投递生命周期（delivered/bounced 由 Resend 回调更新）。
 */
export type EmailDirection = 'out' | 'in';
export type EmailStatus = 'sent' | 'failed' | 'delivered' | 'bounced' | 'received';

@Entity('emails')
@Index(['targetType', 'targetId', 'createdAt'])
export class Email {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  direction: EmailDirection;

  @Column({ type: 'text' })
  fromAddr: string;

  @Column({ type: 'text' })
  toAddr: string;

  @Column({ type: 'text' })
  subject: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'boolean', default: false })
  isHtml: boolean;

  @Column({ type: 'text', default: 'sent' })
  status: EmailStatus;

  /** Resend 邮件 id / 入站 Message-ID，用于回调回写状态 */
  @Index()
  @Column({ type: 'text', nullable: true })
  providerMessageId: string | null;

  @Index()
  @Column({ type: 'text', nullable: true })
  targetType: TargetType | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  targetId: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
