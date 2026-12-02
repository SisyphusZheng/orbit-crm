import { Column, Entity, Index, OneToMany, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Opportunity } from './opportunity';

/**
 * 管道阶段是数据而非代码枚举（Twenty 同款思路）：
 * 看板列、漏斗统计都由该表驱动，后续可加阶段编辑页。
 */
@Entity('pipeline_stages')
@Unique('UQ_pipeline_stages_workspace_id', ['workspaceId', 'id'])
export class PipelineStage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多租户归属：所有业务数据按工作区隔离（默认工作区为存量数据回填目标） */
  @Index()
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'text' })
  name: string;

  /** 看板列排序 */
  @Column({ type: 'int' })
  position: number;

  /** 胜出/失败阶段用于结束态样式与漏斗计算 */
  @Column({ type: 'boolean', default: false })
  isWon: boolean;

  @Column({ type: 'boolean', default: false })
  isLost: boolean;

  @Column({ type: 'text', nullable: true })
  color: string;

  @OneToMany(() => Opportunity, (opportunity) => opportunity.stage)
  opportunities: Opportunity[];
}
