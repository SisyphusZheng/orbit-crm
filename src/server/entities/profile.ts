import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
} from 'typeorm';

/**
 * profiles 与 Supabase auth.users 1:1（id 复用 auth 用户 id）。
 * 首次登录时由认证中间件按需同步（upsert），业务表只关联 profile.id。
 */
@Entity('profiles')
export class Profile {
  @PrimaryColumn('uuid')
  id: string;

  @Column({ type: 'text', unique: true })
  email: string;

  @Column({ type: 'text', nullable: true })
  name: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
