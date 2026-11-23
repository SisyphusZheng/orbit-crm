import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { repository, withTransaction, type DbExecutor } from './executor';
import {
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  DEFAULT_WORKSPACE_SLUG,
  DEV_USER_ID,
} from '../domain/workspace-constants';
import { Membership } from '../entities/membership';
import { PipelineStage } from '../entities/pipeline-stage';
import { Workspace } from '../entities/workspace';

/** 默认销售管道阶段（看板列由该表驱动，可后续做成可编辑） */
export const DEFAULT_STAGES: Array<
  Pick<PipelineStage, 'name' | 'position' | 'isWon' | 'isLost' | 'color'>
> = [
  { name: 'Lead', position: 1, isWon: false, isLost: false, color: '#a3a3a3' },
  { name: 'Qualified', position: 2, isWon: false, isLost: false, color: '#f59e0b' },
  { name: 'Meeting', position: 3, isWon: false, isLost: false, color: '#3b82f6' },
  { name: 'Proposal', position: 4, isWon: false, isLost: false, color: '#8b5cf6' },
  { name: 'Negotiation', position: 5, isWon: false, isLost: false, color: '#ec4899' },
  { name: 'Won', position: 6, isWon: true, isLost: false, color: '#10b981' },
  { name: 'Lost', position: 7, isWon: false, isLost: true, color: '#ef4444' },
];

/** 为指定工作区灌入默认 7 个阶段（幂等：该工作区已有阶段时跳过）。 */
export async function seedDefaultStages(executor: DbExecutor, workspaceId: string): Promise<number> {
  const repo = repository(executor, PipelineStage);
  const count = await repo.count({ where: { workspaceId } });
  if (count > 0) return 0;
  const rows = DEFAULT_STAGES.map((stage) =>
    repo.create({ ...stage, id: randomUUID(), workspaceId }),
  );
  await repo.save(rows);
  return rows.length;
}

/**
 * 本地 Node 开发引导：确保默认工作区 + 开发用户 owner membership + 默认阶段存在。
 * 只在 `next dev`（本地 Node 进程）首次初始化时执行一次；Workers / 生产由迁移负责。
 */
export async function bootstrapDefaultWorkspace(ds: DataSource): Promise<void> {
  await withTransaction(ds, async (em) => {
    const workspaceRepo = repository(em, Workspace);
    let workspace = await workspaceRepo.findOneBy({ slug: DEFAULT_WORKSPACE_SLUG });
    if (!workspace) {
      await workspaceRepo
        .createQueryBuilder()
        .insert()
        .values({
          id: DEFAULT_WORKSPACE_ID,
          name: DEFAULT_WORKSPACE_NAME,
          slug: DEFAULT_WORKSPACE_SLUG,
        })
        .orIgnore()
        .execute();
      workspace = await workspaceRepo.findOneBy({ slug: DEFAULT_WORKSPACE_SLUG });
    }
    if (!workspace) throw new Error('[seed] 默认工作区初始化失败');

    const membershipRepo = repository(em, Membership);
    const membership = await membershipRepo.findOneBy({
      userId: DEV_USER_ID,
      workspaceId: workspace.id,
    });
    if (!membership) {
      await membershipRepo
        .createQueryBuilder()
        .insert()
        .values({
          id: randomUUID(),
          workspaceId: workspace.id,
          userId: DEV_USER_ID,
          role: 'owner',
        })
        .orIgnore()
        .execute();
    }

    await seedDefaultStages(em, workspace.id);
  });
}
