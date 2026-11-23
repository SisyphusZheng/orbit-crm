import { Hono } from 'hono';
import { repository } from '../../db/executor';
import { PipelineStage } from '../../entities/pipeline-stage';
import type { ApiEnv } from '../context';

/** 管道阶段只读：看板列与创建表单的数据源（按当前工作区隔离） */
export const pipelineRouter = new Hono<ApiEnv>().get('/', async (c) => {
  const db = c.get('db');
  const stages = await repository(db, PipelineStage).find({
    where: { workspaceId: c.var.workspace.id },
    order: { position: 'ASC' },
  });
  return c.json(stages);
});
