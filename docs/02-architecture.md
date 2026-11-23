# 架构设计（仿 Twenty CRM）

> 项目定位：**最小多租户** CRM（参考 Twenty 范式独立实现）。每一条选型都给出“为什么”；能力描述以代码路径为准，与实现不一致处视为待修正项。

## 1. 总体形态

单体 Next.js 应用（App Router），**Hono 作为 API 层挂载在 Next 的路由处理器内**：

```
浏览器 (React 19 / shadcn/ui)
   │  fetch /api/*
   ▼
Next.js Route Handler  app/api/[[...route]]/route.ts
   ▼
Hono App（workspace 解析 + 13 个路由模块 / zod 校验 / 统一错误 / 认证 / 限流·日志·body 上限 / 健康与就绪探针）
   ▼
Workspace 上下文（membership → workspaceId + role；无成员 403，跨租户 404）
   ▼
Service 层（workspace-scoped 查询 + 业务规则 + 审计事件 + 事务级联清理）
   ▼
TypeORM DataSource / 实体（12 个：9 张业务表 + workspaces/memberships + profiles）
   ▼
PostgreSQL（开发：本地 PG；生产：Supabase 托管）
```

**为什么这么设计**

- **Hono 而非 Next Server Actions**：API 层与 UI 框架解耦，路由、中间件、错误处理集中；Hono 零依赖可移植到 Cloudflare Workers/Bun，为将来独立部署留路。
- **TypeORM**：与仿照目标 Twenty 的服务端（NestJS + TypeORM + PostgreSQL）同源，其装饰器实体使领域模型"自解释"；schema 演进走 SQL 迁移（见 §7）。
- **Supabase**：PostgreSQL 托管 + Auth 二合一；开发期用本地 PG，生产切 Supabase 主要换连接串与认证环境变量。
- **shadcn/ui**：源码进仓库、完全可定制——CRM 的密集表格/看板场景需要深度定制默认组件库给不了的细节。

## 2. 目录结构（src/，与代码一致）

```
src/
  app/                    # Next.js App Router
    login/                # 登录/注册（Supabase 未配置时展示「本地开发模式」入口）
    (app)/                # 主应用壳（侧边栏布局）
      dashboard/ companies/ people/ deals/ tasks/
    api/[[...route]]/     # Hono 挂载点
  components/
    ui/                   # shadcn/ui 生成组件（cn 包做类名合并）
    data-table/           # 通用表格：服务端分页/排序 + 单关键词搜索
    kanban/               # dnd-kit 看板
    records/              # 记录详情抽屉（字段/备注/任务/邮件/时间线）
    entities/             # 公司/联系人/商机表单对话框
    layout/               # 侧边栏、收藏、⌘K 命令面板、应用壳
  server/
    api/                  # Hono 路由模块（含 workspaces.ts）、schemas.ts（zod 单一来源）、context.ts
    services/             # 业务 service + tenant.ts（workspace scoped 助手）
    entities/             # 12 个 TypeORM 实体（含 Workspace / Membership）
    domain/               # workspace 常量（默认工作区 id / slug）
    db/                   # DataSource、运行时配置、seed、migrations/*.sql（001_init → 002_workspaces）
    middleware/           # auth.ts、security.ts、workspace 解析（membership → workspace 上下文）；错误处理见 api/app.ts onError
  lib/                    # supabase 浏览器 client、api-client、format、DTO 类型
```

> 说明：不存在 `(auth)/`、`(dashboard)/`、`settings/` 路由组；登录页在 `app/login/`，主应用在 `app/(app)/`。数据表格的列显隐、行密度已实现（前端视图偏好，不持久化）；列宽拖拽、批量选择、多条件筛选**未实现**（Roadmap）。

## 3. 数据模型

```
workspaces 1 ──< memberships >── profiles（workspace 租户边界 + 角色 owner/admin/member）
profiles（Supabase auth.users 同步）
companies 1 ──< N people
companies 1 ──< N opportunities >── N:1 pipeline_stages
people    1 ──< N opportunities（primary_contact，可空）

notes        polymorphic: targetType(company|person|opportunity) + targetId
tasks        同上 + dueAt + status
activities   时间线统一视图（来源类型 + 来源ID + 摘要 + createdAt）
favorites    user + targetType + targetId（侧边栏收藏）
emails       出站/入站邮件（direction/status/providerMessageId + 多态挂载）
```

- 主键用 `uuid`；所有表带 `createdAt/updatedAt`，写操作经 Service 层落 `activities` 事件，时间线 = 各来源事件按时间归并。路径参数 `:id` 经 uuid 守卫（非法即 404）。
- **删除策略**：实体删除时由 Service 级联清理其备注/任务/收藏（多态表无 FK，手动清理防孤儿数据）；`activities` 保留作为审计痕迹，删除本身不写审计事件（时间线历史不随记录消失）。
- **预留演进（Attio 式路径）**：核心实体带 `customFields jsonb`，P2 再引入字段元数据表。
- 管道阶段 `pipeline_stages` 为数据而非枚举（Twenty 同款思路），看板列由该表驱动。
- **多租户边界**：9 张业务表带 `workspaceId`（迁移 `002_workspaces.sql` 建表 + 回填默认工作区）；所有查询/写入经 workspace-scoped 助手强制注入 `workspaceId`，跨租户 `GET /:id` 返回 404；无 membership 用户访问业务端点返回 403。`favorites` 同时保留 `userId`（用户偏好）。成员管理/邀请 UI、记录级权限、RLS 仍未实现（Roadmap）。

## 4. 认证与权限

- **Supabase Auth（邮箱 + 密码）**：前端 `@supabase/ssr` 管理 session；Hono 侧 `authMiddleware` 校验 JWT 并注入 `profile`（auth.users 同步后的本地用户）。
- **服务端运行时配置**：服务端只读 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`（不再依赖 `NEXT_PUBLIC_*`）；生产缺少配置时所有 API 前置 fail-fast 返回 503。
- **开发直通**：非生产环境，或显式 `ALLOW_DEV_BYPASS=true`（仅本地 wrangler preview 用）时使用固定开发用户；生产环境若设置 `ALLOW_DEV_BYPASS=true` 会直接拒绝启动认证链。
- **注册默认关闭**（`ALLOW_SIGNUP` 默认 false）：Supabase 认证成功但本地 `profiles` 无记录的新用户返回 403；演示环境只保留登录。
- **workspace 请求链路**：`JWT`（authMiddleware 校验 Supabase token → 同步 `profiles` 行）→ `membership`（按 userId 查 workspaces/memberships）→ workspace 上下文（`X-Workspace-Id` 指定；缺省取当前用户首个 membership；header 指向非本人 workspace → 403）→ service 层 scoped 查询（所有 where 强制 `workspaceId`）。`GET /api/workspaces` 返回可访问工作区与角色；`POST /api/workspaces` 创建并自动种 7 个默认管道阶段。
- **角色（最小闸门）**：owner/admin/member；member 不可删除公司/联系人/商机、不可创建工作区（403），其余写操作允许。邀请流、成员管理 UI、记录级权限、RLS 未实现（Roadmap）。

## 5. 前端关键实现

| 场景 | 方案 | 状态 |
| --- | --- | --- |
| 表格视图 | TanStack Table + shadcn Table（服务端分页、服务端排序、单关键词搜索） | 已实现 |
| 表格增强 | 列显隐（前端偏好）/ 行密度切换 / 行键盘可达 | 已实现 |
| 表格增强（二期） | 列宽拖拽 / 多条件筛选 / 批量选择 / 视图保存 | 未实现（Roadmap） |
| 工作区 | workspace 隔离（membership + workspaceId 查询注入、`X-Workspace-Id`、三角色最小闸门） | 已实现（API 层） |
| 工作区 UI | 工作区切换器 / 成员页 / 邀请流 / 角色管理 | 未实现 |
| 看板 | dnd-kit 拖拽换列 → 乐观更新 + API 回写 + 失败回滚 | 已实现 |
| 命令面板 | cmdk（⌘K：全局搜索 + 快速跳转） | 已实现 |
| 仪表盘 | recharts（阶段金额分布柱图、月度新增柱图、KPI、Top 商机）+ **复盘指标**：赢单率、阶段转化漏斗（仅非终态）、平均阶段停留天数、输单原因分布 | 已实现 |
| 转化漏斗 | 漏斗图 / 赢单率 / 阶段停留时长 | 已实现（数据契约见 docs/04 §复盘；API 为 `GET /api/dashboard` 的 `winRate/funnel/avgStageDays/lostReasons`） |
| 表单 | react-hook-form + zod（schema 与 API 校验同源） | 已实现 |
| 邮件 | 出站 Resend（无 key 时模拟）+ 入站 webhook + 状态回调 | 已实现 |
| 通知 | sonner | 已实现 |

## 6. 质量与验收

1. **构建门（可复现）**：`pnpm lint`、`pnpm typecheck`、`pnpm build` 由 CI（`.github/workflows/ci.yml`）强制执行；本地 `pnpm build` 路由表共 9 条（8 个页面条目 + 1 个 `/api/[[...route]]` 通配，`/_not-found` 由框架生成）。
2. **功能验收**：`scripts/seed-demo.mjs` 可复现演示数据；关键路径以人工走查 + 截图记录（`docs/screenshots`），**浏览器自动化 E2E 尚未实现**，README 不对此作"已自动化"的声明。
3. **代码**：分层不越界（UI 不直接触库；组件只经 `lib/api-client` 访问 API）、统一错误响应（`AppError` + `onError`；zod 校验经统一 hook 输出 `{ error }`）、迁移可重放（SQL 迁移，见 §7）。
4. **测试**：`pnpm test`（vitest，Node 环境）覆盖 zod schema 契约、API 错误解析、queryKey 失效矩阵、认证 fail-fast、格式化与记录映射；租户隔离另有端到端验收脚本 `pnpm verify:tenancy`（需本地 dev server：双租户 A/B、跨租户 404、角色 403）；Playwright 关键路径 smoke 仍在 Roadmap（需要浏览器环境）。
5. **迁移门**：CI 的 postgres:17 job 连跑两次 `pnpm db:migrate`，第二次必须是 no-op，保证 001→002… 顺序执行且幂等。

## 7. 已知限制与演进项

- **迁移流程**：开发期 `synchronize` 只按 `NODE_ENV !== 'production'` 开启；生产/CI 走 `pnpm db:migrate`，按文件名顺序执行 `001_init.sql → 002_workspaces.sql → …`（幂等，执行记录在 `schema_migrations`，已有库可用 `--baseline` 登记）。迁移文件由本地库 `pg_dump --schema-only` 生成，不得手改生产库。
- **多租户边界**：workspace 隔离在应用层实现（membership + workspaceId 查询注入），**没有 RLS 作为第二道防线**；成员管理/邀请/角色管理 UI、记录级权限未完成；唯一性仍是全局约束（`people.email` 等的 workspace 级唯一索引待随字段引擎一起做）。
- **删除审计（已实现）**：删除在事务内级联清理备注/任务/收藏/邮件，并写 `deleted` 审计事件（含级联影响范围）；时间线仍保留历史。
- **customFields 仅在 DB 层预留**：API schema 未暴露（P2 引入字段元数据表时再开放）。
- **认证校验为每请求远程 getUser**：Supabase 场景每请求多一次 RTT；可换 JWKS 本地验签（已预留切换点）。
- **开发直通用户双开关**：非生产环境或显式 `ALLOW_DEV_BYPASS=true`；生产环境设置该变量会被配置断言直接拒绝（fail-closed）。
- **看板一次拉取上限 200 条**：超出部分需筛选后查看（P2 改无限滚动/按列分页）。
- **写路径事务（已实现）**：业务写 + 审计事件 + 级联删除统一在 `db.transaction` 内，避免「业务已提交但审计失败」。
- **健康检查**：`/api/health`（liveness，纯进程存活）与 `/api/ready`（readiness：运行时配置断言 + `SELECT 1`，1.5s 超时，失败 503）注册在所有业务中间件之前，不鉴权、不做 body 限流/DB 生命周期管理，可被外部监控直接探活。
- **Workers 体积**：TypeORM 依赖较大，`.open-next` server bundle 需在 deploy 前用 `wrangler deploy --dry-run` 实测体积，超出免费档限制时需拆包或升档（见 docs/03）。
