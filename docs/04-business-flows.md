# 业务流程全景与全链路集成

> 文档口径（2026-11-23，对齐当前工作区代码）：
> **已实现** = 有 UI 与 API（或脚本）可点到、行为可复现；**进行中** = 本迭代已开工、契约已定，但尚未达到可演示/可验收；**规划** = 未排期，只作为演进方向，不计入当前功能承诺。
> 多租户边界（最小切片）见 [docs/01-benchmark-evaluation.md §二](01-benchmark-evaluation.md)；本文所有状态以代码为准，不把 Roadmap 写成现状。

## 一、产品边界（先定范围，再谈覆盖）

- **目标用户**：5–50 人 B2B 销售团队（SaaS / 软件 / 企业服务）的**新签场景**。
- **当前形态**：**最小多租户切片**——9 张业务表按 `workspaceId` 隔离，API 用 `X-Workspace-Id` 选择工作区（缺省取首个 membership），删除公司/联系人/商机有 owner|admin 角色闸门；成员邀请 UI/RLS 未做（见 docs/01 §二）。
- **核心流程**：建档（公司/联系人）→ 商机流转（7 阶段管道）→ 跟进（备注/任务/邮件/时间线）→ 成交/输单复盘。
- **当前明确不做**（切片阶段缺前提，或投入产出不匹配）：线索池/客户公海、商机审批流、多币种、移动端、邮件序列、日历/企微集成、自定义对象/字段引擎。理由与取舍见 docs/01 §二。

因此下面这张“常规 CRM 全业务地图”只承诺覆盖主链；支撑流程按 **已实现/进行中/规划** 逐项标注，不做“文档先行”。

## 二、主链覆盖度

| # | 环节 | 当前覆盖 | 状态 | 代码路径 |
| --- | --- | --- | --- | --- |
| 1 | 获客 Lead | 无线索实体；外部线索只能以备注/邮件形式沉淀，尚无“线索池 → 转化为公司+联系人+商机”的动作 | 规划 | （数据模型缺 lead 实体） |
| 2 | 资格 Qualify | 无评分/资格字段，是否合格靠人工备注判断 | 规划 | — |
| 3 | 商机 Pipeline | 7 阶段数据驱动看板、dnd-kit 拖拽、乐观更新 + 失败回滚、表格双视图、阶段金额分布；表格已有搜索/排序/分页/列显隐/行密度，服务端多条件筛选与批量操作未实现 | 已实现 | `src/server/entities/opportunity.ts`、`src/server/entities/pipeline-stage.ts`、`src/server/services/opportunity.service.ts`、`src/app/(app)/deals/page.tsx`、`src/components/kanban/kanban-board.tsx` |
| 4 | 跟进 Activity | 备注/任务/邮件三类挂载记录 + 统一时间线；限制：任务无负责人与到期提醒、邮件无模板/线程/回复（见第四节） | 已实现（有限制） | `src/components/records/record-notes.tsx`、`record-tasks.tsx`、`record-emails.tsx`、`record-timeline.tsx`、`src/server/services/note.service.ts`、`task.service.ts`、`email.service.ts` |
| 5 | 成交 Close | Won/Lost 终态阶段；进入终态自动记 `closedAt`，Lost 可选 `lostReason`（枚举见第三节），回到进行中自动清空 | 已实现 | `src/server/services/opportunity.service.ts`（终态字段维护）、`src/app/(app)/deals/page.tsx`（拖入 Lost 时选原因）、`src/server/domain/lost-reasons.ts`、`src/server/api/schemas.ts` |
| 6 | 交接 Handoff | 无订单/续约/客服对象，交接只能靠备注 | 规划 | — |
| 7 | 复盘 Review | 赢单率、阶段分布、平均阶段停留、平均关闭周期、输单原因分布（指标定义见第三节） | 已实现 | `src/server/services/dashboard.service.ts`、`src/app/(app)/dashboard/page.tsx`、`src/app/(app)/dashboard/charts.tsx` |
| 8 | 数据治理 | 导入导出/去重/合并/字段唯一性校验均未做 | 规划 | README Roadmap；当前库已有重复公司，靠 `pnpm db:reset` 恢复干净演示数据 |
| 9 | 协作 | 最小多租户已实现：workspace 隔离 + owner/admin/member 角色（删除闸门）+ 工作区列表/创建 API（前端切换器未做）；成员邀请 UI/公海/审批未做 | 已实现（隔离/闸门）/ 规划（成员 UI） | `src/server/middleware/workspace.ts`、`src/server/api/routes/workspaces.ts`、`src/server/db/migrations/002_workspaces.sql` |
| 10 | 集成 | 邮件已实现；日历/通用 webhook 未做（仅有邮件 webhook） | 已实现 / 规划 | 第四节 |

## 三、复盘指标定义（与代码一致）

`GET /api/dashboard` 返回 `winRate / stageDistribution / avgStageDays / avgClosedDays / lostReasons` 五个复盘字段，前端在仪表盘渲染。所有指标都**按当前 workspace 聚合**（多租户隔离已实现），但仍是全量快照：不分负责人、不带时间窗口；时间范围/负责人维度列为规划。

| 指标 | 定义 / 公式 | 数据来源与实现 | 展示位置 |
| --- | --- | --- | --- |
| 赢单率 `winRate` | `Won 商机数 / (Won 商机数 + Lost 商机数)`；只统计已进入终态阶段的商机；无终态商机时后端返回 0，UI 显示 0% 并保留口径说明。**契约返回值是 0–1 小数**，前端按 `×100 取整` 展示百分比。 | `dashboard.service.ts`：`opportunities JOIN pipeline_stages`，`COUNT(*) FILTER (WHERE s."isWon")` / `(WHERE s."isLost")` | 「赢单率与阶段效率」卡片 + 进度条 |
| 阶段分布 `stageDistribution` | 按 `pipeline_stages.position` 升序，**仅非终态阶段**（`isWon=false AND isLost=false`）；每项 `{stageId,name,count}`，`count` = 当前处于该阶段的商机数。这是**存量分布口径**（原字段名 `funnel` 已改名，避免被误读成转化率）；不是跨阶段累计、也不含 Won/Lost；“曾到达某阶段/累计转化率”需要用 `activities` 的 `stage_changed` 轨迹重算，列为规划。 | `dashboard.service.ts`：`stageDistribution` = `pipelineRows.filter(!isWon && !isLost).map({stageId,name,count})` | `charts.tsx` 阶段分布卡片（文案明确“存量分布，不是转化率”） |
| 平均阶段停留 `avgStageDays` | 进行中商机**在当前阶段**的平均停留天数 = `AVG(now() - COALESCE(stageEnteredAt, createdAt))`，单位天、保留 1 位小数；Won/Lost 不计入；`stageEnteredAt` 缺失时回退 `createdAt`。 | `dashboard.service.ts`：`AVG(EXTRACT(EPOCH FROM (now() - COALESCE(...))) / 86400)` | 「赢单率与阶段效率」卡片 |
| 平均关闭周期 `avgClosedDays` | 已成交/已输单商机的生命周期 = `AVG(closedAt - createdAt)`，单位天、保留 1 位小数；无终态商机时返回 0，UI 显示「—」。用于回答「一单平均打多久」。 | `dashboard.service.ts`：`AVG(EXTRACT(EPOCH FROM ("closedAt" - "createdAt")) / 86400)`（Won/Lost） | 仪表盘 KPI 卡「平均关闭周期」 |
| 输单原因分布 `lostReasons` | 按 `lostReason` 分组计数，仅统计有值（Lost 终态）的商机，按数量倒序；枚举 `price / competitor / no_budget / no_decision / other`，前端映射中文（价格因素/竞品胜出/预算不足/决策未通过/其他）。 | `dashboard.service.ts` 分组查询；`src/server/domain/lost-reasons.ts`（枚举）、`src/lib/lost-reasons.ts`（中文标签） | 「输单原因分布」卡片 |

口径边界：① `stageDistribution` 是“当前阶段的存量分布”，不要说成“历史累计转化漏斗”；② 指标已按 workspace 过滤，但仍无负责人/时间维度，列为规划；③ 赢单率样本很小时（演示数据 2 胜 2 负）只适合说明算法，不适合当经营结论。

## 四、全链路邮件（已实现，含已知限制）

```
出站：记录抽屉填写 → POST /api/emails → Resend API → emails 表 + activities(email_sent)
                                        └ POST /api/webhooks/resend（svix 验签）→ 回写 delivered / bounced
入站：客户回信 → Cloudflare Email Worker → POST /api/webhooks/inbound（X-INBOUND-SECRET 共享密钥）
                                        → 按 SMTP 收件地址定位工作区 → 匹配联系人并记录时间线
```

- **已实现**：出站未配置 `RESEND_API_KEY` 时为开发模拟（只落库不外发，`providerMessageId` 带 `demo-`/`dev-` 前缀）；状态生命周期 `sent → delivered / bounced`（Resend 回调，svix 签名 + 5 分钟时间戳容差）；入站共享密钥校验、按发件人邮箱反查联系人并挂时间线；发送失败也落库（status=failed）便于排障。
- **代码路径**：`src/server/api/routes/emails.ts`、`src/server/api/routes/webhooks.ts`、`src/server/services/email.service.ts`、`src/components/records/record-emails.tsx`、`src/server/services/activity.service.ts`。
- **工作区归属**。用 `INBOUND_WORKSPACE_ROUTES` 将 SMTP 信封收件地址绑定到工作区 UUID。应用只在该工作区内按发件人匹配联系人，未唯一命中时在同一工作区保存为独立邮件。未知收件地址返回 404，缺少映射配置或目标工作区不可用时返回 503。带有 Message-ID 的重复投递按工作区去重。
- **已知限制（不隐藏）**：收件人/主题/正文手填，不自动带出联系人邮箱；无模板、无回复、无线程合并；公司记录不聚合其联系人的邮件；入站未命中不提供手动关联。以上均为规划。
- **演示注意**：本地 `.env.local` 未配置 Resend（key 为空）时邮件是**模拟发送**，演示时按“开发模拟、只落库不外发”说明，不要声称真实外发。

集成配置：

| 环境变量 | 用途 | 缺省行为 |
| --- | --- | --- |
| `RESEND_API_KEY` | Resend 出站 | 模拟发送（仅落库） |
| `RESEND_FROM` | 发件人地址（需在 Resend 验证域名） | `onboarding@resend.dev` |
| `RESEND_WEBHOOK_SECRET` | Resend 状态回调 svix 验签 | dev 放行 / 生产拒绝 |
| `INBOUND_SECRET` | 入站邮件转发共享密钥 | dev 放行 / 生产拒绝 |
| `INBOUND_WORKSPACE_ROUTES` | 小写收件地址到工作区 UUID 的 JSON 对象 | 拒绝入站请求 |

Cloudflare Email Worker（部署在 CF 侧，与本项目同账号）：

```js
export default {
  async email(message, env) {
    const raw = await new Response(message.raw).text();
    const response = await fetch("https://<你的域名>/api/webhooks/inbound", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-INBOUND-SECRET": env.INBOUND_SECRET },
      body: JSON.stringify({
        from: message.from,
        to: message.to, // SMTP 信封收件地址
        subject: message.headers.get("subject") ?? "",
        body: raw.slice(0, 50000), // P1: 用 postal-mime 解析正文
        messageId: message.headers.get("message-id"),
      }),
    });
    if (response.status === 404) {
      message.setReject("Recipient not configured");
    } else if (!response.ok) {
      throw new Error(`CRM inbound email returned ${response.status}`);
    }
  },
};
```

## 五、支撑流程状态总表

| 能力 | 状态 | 说明 / 代码路径 |
| --- | --- | --- |
| 表格增强（多条件筛选 / 批量操作 / 列宽拖拽） | 规划 | 当前已有搜索 + 排序 + 分页 + 列显隐 + 行密度（纯前端视图偏好，不持久化）；服务端筛选未开放、批量未做（`src/components/data-table/data-table.tsx`） |
| CSV 导入导出 / 去重合并 / 字段唯一约束 | 规划 | README Roadmap；当前库有重复公司，导入前应先做治理 |
| 任务负责人 / 到期提醒 / 通知中心 | 规划 | `Task` 实体无 assignee（`src/server/entities/task.ts`）；唯一“通知”是 sonner toast |
| 全局活动流 / 审计操作人 | 已实现（记录级）/ 规划（全局） | `activities` 有 `actorId`，记录抽屉时间线已展示事件；全局 feed 与操作人展示未做 |
| 工作区隔离 / 角色闸门 | 已实现 | 9 表 `workspaceId` + `X-Workspace-Id` + membership 校验；删除公司/联系人/商机 owner|admin，member 403（`src/server/middleware/workspace.ts`、`src/server/api/routes/workspaces.ts`、`002_workspaces.sql`） |
| 成员管理 / 邀请 UI、RBAC 细分、RLS 纵深 | 规划 | 成员邀请、角色管理页未做；RLS 列为可选加固，当前应用层过滤是唯一强制层 |
| 自定义字段 | 规划 | 实体有 `customFields jsonb` 预留，API 未暴露 |
| 健康检查 / 生产迁移 | 已实现 | `scripts/db-migrate.mjs`（多文件幂等）+ `src/server/db/migrations/001_init.sql`、`002_workspaces.sql`；`/api/health` 存活、`/api/ready` 就绪 |
| 测试 / CI | 已实现 | `vitest run`（7 个测试文件 / 59 用例）+ `.github/workflows/ci.yml`（lint/typecheck/test/build）；工作区隔离的行为验收由 `scripts/verify-tenancy.mjs` 覆盖 |

## 六、演示数据链路（10 分钟演示怎么准备）

- `pnpm db:seed`（`scripts/seed-demo.mjs`，workspace-aware）：**幂等、固定 UUID 命名空间、直连 PG、无需 dev server**；默认工作区（`slug=default`）写入 8 公司 / 12 联系人 / 13 商机（9 进行中、2 赢单、2 输单）/ 6 备注 / 6 任务（含 1 条逾期、1 条已完成）/ 3 收藏 / 4 封邮件；商机 `createdAt` 分布在近 6 个月，Won/Lost 带 `closedAt`，Lost 带 `lostReason`（`competitor`/`no_budget`）。同时幂等创建 `slug=empty-demo` 空工作区（租户 B owner）与成员关系（dev=owner@default；tenant-b=member@default / owner@empty-demo）；empty-demo 始终保持 0 业务数据。重跑只重建演示命名空间内的行，不碰其他数据。
- `pnpm db:reset`（`scripts/reset-demo.mjs`）：打印将清空的表与行数 → TRUNCATE 8 张业务数据表（保留 `profiles` / `workspaces` / `memberships` / `pipeline_stages` 配置身份表）→ 重灌演示数据；单事务，失败回滚；非交互环境需 `--yes`（终端下会二次确认）。清理历史冒烟/重复数据用 `pnpm db:reset`，`db:seed` 不负责清理非演示数据。
- **隔离验收**：`APP_ENV=development pnpm dev`（另开终端）→ `pnpm verify:tenancy`（即 `node scripts/verify-tenancy.mjs`）；断言 A 有数据/B 空、跨租户 404、member 删除 403、owner 删除成功、dashboard 新字段存在。未用 `APP_ENV=development` 启动时，B 身份相关断言会 SKIP 并提示启动方式。
- **演示顺序建议**：仪表盘（赢单率/阶段分布/平均关闭周期/输单原因）→ 商机看板把一张卡拖到 Lost（选输单原因）→ 公司/联系人抽屉看时间线与邮件 → ⌘K 全局搜索 → 任务页（列表按到期日升序，首条即逾期任务）→ 租户隔离说明（A/B 两个工作区数据互不可见，可现场跑 verify-tenancy）。
- **底线**：本地未配置 `RESEND_API_KEY` 时邮件为模拟发送；演示数据里的历史邮件是种子数据，不是真实往来。
