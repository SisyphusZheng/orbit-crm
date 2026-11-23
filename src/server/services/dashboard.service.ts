import { Company } from '../entities/company';
import { type LostReason, LOST_REASONS } from '../domain/lost-reasons';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { PipelineStage } from '../entities/pipeline-stage';
import { Task } from '../entities/task';
import { rawQuery, repository, type DbExecutor } from '../db/executor';

interface PipelineRow {
  stageId: string;
  name: string;
  color: string | null;
  count: number;
  amount: number;
  isWon: boolean;
  isLost: boolean;
}

export interface DashboardStats {
  counts: { companies: number; people: number; openOpportunities: number; openTasks: number };
  /** 各阶段商机数量与金额（含 Won/Lost 终态，漏斗图/看板共用） */
  pipeline: Array<{ stageId: string; name: string; color: string | null; count: number; amount: number }>;
  /** B 口径：阶段分布（仅非终态阶段，排除 isWon/isLost） */
  stageDistribution: Array<{ stageId: string; name: string; count: number }>;
  /** 近 6 个月新增商机趋势 */
  monthly: Array<{ month: string; count: number; amount: number }>;
  topOpen: Array<
    Omit<Opportunity, 'company' | 'stage' | 'contact'> & {
      company: Company | null;
      stage: PipelineStage;
    }
  >;
  /** 赢单率 = Won / (Won + Lost)，无终态商机时为 0 */
  winRate: number;
  /** 进行中商机在当前阶段的平均停留天数（stageEnteredAt 缺失时回退 createdAt） */
  avgStageDays: number;
  /** 终态商机（Won/Lost）从创建到关闭的平均天数；无数据为 0 */
  avgClosedDays: number;
  /** 输单原因分布 */
  lostReasons: Array<{ reason: LostReason; count: number }>;
}

interface WinRateRow {
  won: number;
  lost: number;
}

interface AvgRow {
  avg: number;
}

interface LostReasonRow {
  reason: string;
  count: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export async function getDashboardStats(
  db: DbExecutor,
  workspaceId: string,
): Promise<DashboardStats> {
  const [companies, people, openOpportunities, openTasks] = await Promise.all([
    repository(db, Company).count({ where: { workspaceId } }),
    repository(db, Person).count({ where: { workspaceId } }),
    repository(db, Opportunity)
      .createQueryBuilder('opportunity')
      .innerJoin('opportunity.stage', 'stage')
      .where('opportunity.workspaceId = :workspaceId', { workspaceId })
      .andWhere('stage.isWon = false AND stage.isLost = false')
      .getCount(),
    repository(db, Task).count({ where: { workspaceId, status: 'open' } }),
  ]);

  const pipelineRows = await rawQuery<PipelineRow[]>(
    db,
    `SELECT s.id AS "stageId", s.name AS name, s.color AS color,
            s."isWon" AS "isWon", s."isLost" AS "isLost",
            COUNT(o.id)::int AS count, COALESCE(SUM(o.amount), 0)::float AS amount
       FROM pipeline_stages s
       LEFT JOIN opportunities o ON o."stageId" = s.id AND o."workspaceId" = $1
      WHERE s."workspaceId" = $1
      GROUP BY s.id, s.name, s.color, s.position, s."isWon", s."isLost"
      ORDER BY s.position ASC`,
    [workspaceId],
  );
  const pipeline: DashboardStats['pipeline'] = pipelineRows.map((row) => ({
    stageId: row.stageId,
    name: row.name,
    color: row.color,
    count: row.count,
    amount: row.amount,
  }));

  const [winRateRow] = await rawQuery<WinRateRow[]>(
    db,
    `SELECT COUNT(*) FILTER (WHERE s."isWon")::int AS won,
            COUNT(*) FILTER (WHERE s."isLost")::int AS lost
       FROM opportunities o
       JOIN pipeline_stages s ON s.id = o."stageId"
      WHERE o."workspaceId" = $1`,
    [workspaceId],
  );

  const [avgStageRow] = await rawQuery<AvgRow[]>(
    db,
    `SELECT COALESCE(
              AVG(EXTRACT(EPOCH FROM (now() - COALESCE(o."stageEnteredAt", o."createdAt"))) / 86400),
              0
            )::float AS avg
       FROM opportunities o
       JOIN pipeline_stages s ON s.id = o."stageId"
      WHERE o."workspaceId" = $1
        AND s."isWon" = false AND s."isLost" = false`,
    [workspaceId],
  );

  const [avgClosedRow] = await rawQuery<AvgRow[]>(
    db,
    `SELECT COALESCE(
              AVG(EXTRACT(EPOCH FROM (o."closedAt" - o."createdAt")) / 86400),
              0
            )::float AS avg
       FROM opportunities o
       JOIN pipeline_stages s ON s.id = o."stageId"
      WHERE o."workspaceId" = $1
        AND (s."isWon" = true OR s."isLost" = true)
        AND o."closedAt" IS NOT NULL`,
    [workspaceId],
  );

  const lostReasonRows = await rawQuery<LostReasonRow[]>(
    db,
    `SELECT o."lostReason" AS reason, COUNT(*)::int AS count
       FROM opportunities o
      WHERE o."workspaceId" = $1 AND o."lostReason" IS NOT NULL
      GROUP BY o."lostReason"
      ORDER BY count DESC`,
    [workspaceId],
  );

  const monthlyRows = await rawQuery<Array<{ month: string; count: number; amount: number }>>(
    db,
    `SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month,
            COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float AS amount
       FROM opportunities
      WHERE "workspaceId" = $1
        AND "createdAt" >= date_trunc('month', now()) - interval '5 months'
      GROUP BY 1
      ORDER BY 1 ASC`,
    [workspaceId],
  );

  // GROUP BY 不产生的空月份补零行，避免趋势图断月
  const now = new Date();
  const monthly = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    return monthlyRows.find((row) => row.month === month) ?? { month, count: 0, amount: 0 };
  });

  const topOpen = await repository(db, Opportunity).find({
    where: { workspaceId, stage: { isWon: false, isLost: false } },
    relations: { company: true, stage: true },
    order: { amount: 'DESC' },
    take: 5,
  });

  const won = winRateRow?.won ?? 0;
  const lost = winRateRow?.lost ?? 0;
  const winRate = won + lost > 0 ? won / (won + lost) : 0;
  const lostReasons = lostReasonRows
    .filter((row): row is LostReasonRow & { reason: LostReason } =>
      (LOST_REASONS as readonly string[]).includes(row.reason),
    )
    .map((row) => ({ reason: row.reason, count: row.count }));

  return {
    counts: { companies, people, openOpportunities, openTasks },
    pipeline,
    // B 口径：漏斗只含非终态阶段（Won/Lost 属于结果，不计入转化漏斗）
    stageDistribution: pipelineRows
      .filter((row) => !row.isWon && !row.isLost)
      .map(({ stageId, name, count }) => ({ stageId, name, count })),
    monthly,
    topOpen,
    winRate,
    avgStageDays: round1(avgStageRow?.avg ?? 0),
    avgClosedDays: round1(avgClosedRow?.avg ?? 0),
    lostReasons,
  };
}
