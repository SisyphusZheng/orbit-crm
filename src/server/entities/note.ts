import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 多态挂载目标：note/task/activity 可附着于公司/联系人/商机 */
export type TargetType = 'company' | 'person' | 'opportunity';

@Entity('notes')
export class Note {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Index()
  @Column({ type: 'text' })
  targetType: TargetType;

  @Index()
  @Column({ type: 'uuid' })
  targetId: string;

  @Column({ type: 'text' })
  body: string;

  /** 当前实现：作者即当前登录用户（写操作时由 Service 注入） */
  @Column({ type: 'text', nullable: true })
  authorId: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
