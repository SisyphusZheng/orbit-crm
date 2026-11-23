# Orbit CRM

一个以 [Twenty CRM](https://github.com/twentyhq/twenty) 为功能与交互蓝本、独立实现的**最小多租户 CRM**，技术栈：**Next.js 16 · React 19 · shadcn/ui · Hono · TypeORM 1.x · PostgreSQL（Supabase-ready）**。

> 覆盖一条完整的业务闭环：建档 → 商机流转 → 跟进 → 复盘。
>
> **边界声明**：当前是**最小多租户**——9 张业务表按 `workspaceId` 隔离，请求经 membership 校验后才会命中数据，跨工作区访问返回 404/403；owner/admin/member 三角色覆盖「删除记录 / 创建工作区」的最小闸门。**成员管理页、邀请流、角色管理 UI 未完成**；Supabase RLS 未启用（Roadmap）。演示数据默认落在 `default` 工作区；隔离验收入口为 `pnpm verify:tenancy`（见「脚本」一节），不建议承载真实多客户的敏感数据。

![仪表盘](docs/screenshots/01-dashboard.png)

## 功能总览

| 模块 | 说明 |
| --- | --- |
| 公司 / 联系人 | 完整 CRUD，公司 1:N 联系人，联系人随公司联动 |
| 商机管道 | 7 阶段**数据驱动**看板（dnd-kit 拖拽流转、乐观更新 + 失败回滚）、表格双视图 |
| 记录详情 | 右侧抽屉：字段网格 + 备注 + 任务 + 邮件 + **统一时间线**（所有变更落 `activities` 事件流） |
| 任务 | 到期日、状态流转、独立任务与挂载任务两类 |
| 邮件 | 出站经 Resend（未配置 key 时降级为落库模拟，不真实外发）；入站经 Cloudflare Email Worker 转发，按发件人邮箱自动挂载联系人；状态回调回写 delivered/bounced |
| 仪表盘 | 4 KPI、阶段金额分布、近 6 个月趋势（缺月补零）、Top 商机；**复盘指标**：赢单率、阶段转化漏斗（不含终态）、平均阶段停留天数、输单原因分布 |
| ⌘K 命令面板 | 跨公司/联系人/商机全局搜索 + 页面跳转 |
| 收藏 | 侧边栏直达；详情页 `?record=<id>` 进 URL，链接可分享 |
| 工作区隔离 | 9 张业务表按 workspace 隔离（`workspaceId` + membership 校验）；请求头 `X-Workspace-Id` 指定工作区，缺省取当前用户首个 membership；跨租户访问 404 / 无成员 403；owner/admin/member 最小角色闸门（member 不可删除记录、不可建工作区）。**成员页/邀请 UI 未完成** |
| 认证 | Supabase Auth（邮箱密码 + JWT 校验）；未配置时本地开发直通（仅非生产）。**最小多租户：认证 + workspace membership 授权**（无成员用户 403） |

更多截图：[docs/screenshots](docs/screenshots)（看板、记录抽屉、命令面板、任务、登录、邮件往来、公司与联系人列表）。
> 截图基于**虚构演示数据**；UI 迭代较快，以实际运行效果为准。

## 架构

```
浏览器（React 19 + shadcn/ui + TanStack Table / dnd-kit / recharts / react-hook-form）
   │ fetch /api/*（自动附 Supabase JWT · 统一错误解析）
Next.js Route Handler  app/api/[[...route]]
   └─ Hono：workspace 中间件（JWT → profiles → membership → workspace 上下文，X-Workspace-Id 可覆盖）
        └─ 13 个路由模块 + 认证/限流/日志 + zod 校验 + 统一错误
             └─ Service 层（workspace-scoped 查询 + 审计事件 + 事务级联清理）
                  └─ TypeORM 实体（12 个：9 张业务表 + workspaces/memberships + profiles）
                       └─ PostgreSQL（开发：本地 PG；生产：Supabase 仅换连接串）
```

关键决策（详见 [docs/02-architecture.md](docs/02-architecture.md)）：

- **Hono 而非 Server Actions**：API 层与 UI 框架解耦——中间件体系、统一错误、路由组合；Hono 可整体迁往 Workers/Bun，为独立部署留路。
- **前后端同源校验**：`src/server/api/schemas.ts` 一份 zod 定义，服务端 `zValidator` 校验、前端表单 resolver 复用；请求体/查询参数白名单 + 参数化 ILIKE + 路径 `:id` uuid 守卫（非法 404）。
- **审计与级联**：实体创建/更新/阶段流转/删除统一写 `activities`（时间线按时间归并）；删除时在事务内级联清理多态关联（备注/任务/收藏/邮件），时间线保留作历史痕迹。
- **阶段即数据**：`pipeline_stages` 是表不是枚举——看板列、阶段徽章、图表颜色全部由该表驱动。
- **已知限制**：[docs/02-architecture.md §7](docs/02-architecture.md) 列明当前取舍（migrations 流程、删除审计、customFields 仅 DB 层预留、成员管理 UI 未完成等）及演进路径。

## 快速开始

```bash
pnpm install
cp .env.example .env.local     # 按需修改 DATABASE_URL；Supabase/邮件可留空

# 1) 本地 PostgreSQL（或直接使用 Supabase 连接串）
brew services start postgresql@17
createdb crm

# 2) 启动 + 灌入演示数据（未配置 Supabase 时认证走本地开发直通用户）
pnpm dev            # http://localhost:3000
pnpm db:seed        # 8 公司 / 12 联系人 / 13 商机 / 备注·任务·收藏（幂等）
```

### 接入 Supabase（生产形态）

复制 `.env.example` 为 `.env.local` 并填写：

```
DATABASE_URL=<Supabase 连接串>
DATABASE_SSL=true
NEXT_PUBLIC_SUPABASE_URL=<项目 URL>          # 客户端构建期注入
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>     # 客户端构建期注入
SUPABASE_URL=<项目 URL>                      # 服务端运行时读取（与上面同一个 URL）
SUPABASE_SERVICE_ROLE_KEY=<service role key>
```

要点：

- `NEXT_PUBLIC_*` 是**构建期**变量（Next.js 会内联进客户端 bundle），CI/构建机必须提前注入；运行时才设置对前端无效。
- 认证即切换为 Supabase Auth（登录页启用邮箱密码表单）；生产环境缺少 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` 会 fail-fast（所有 API 返回 503，不存在"裸奔"）。
- **注册默认关闭**（服务端 `ALLOW_SIGNUP=false`，前端展示由 `NEXT_PUBLIC_ALLOW_SIGNUP` 控制）：新账号需先预置 `profiles` 行或显式开启注册，见 docs/03。
- **最小多租户**：认证回答「你是谁」，membership 回答「你能看哪个 workspace」；成员邀请/角色管理 UI 与 RLS 仍未完成（见边界声明）。

> ⚠️ 生产部署前必须准备数据库 schema（迁移），见 [docs/03-deployment.md](docs/03-deployment.md) 与 docs/02 §7。

## 脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 开发服务器（Turbopack） |
| `pnpm build` / `pnpm start` | 生产构建 / 运行 |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript 静态检查（CI 强制） |
| `pnpm test` | vitest 单元测试（schema / 工具层 / API 错误解析 / 认证配置，见 `src/**/*.test.ts`） |
| `pnpm db:seed` | 演示数据种子（幂等，直连 DATABASE_URL） |
| `pnpm db:migrate` | 按文件名顺序执行 `src/server/db/migrations/*.sql`（001→002…，幂等，生产/CI 建表用） |
| `pnpm verify:tenancy` | workspace 隔离验收脚本（需本地 dev server；断言 A 有数据 / B 为空 / 跨租户 404 / 角色 403） |
| `pnpm db:reset` | 清空业务表并重灌演示数据（仅本地） |

## 部署（Cloudflare Workers，非 Vercel 路线）

OpenNext + Workers + Hyperdrive → Supabase PG：

```bash
# 0) 构建期变量（NEXT_PUBLIC_* 必须在这时注入）
export NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=...

# 1) 生产库 schema（硬前置，之后才有业务表）
pnpm db:migrate

# 2) Cloudflare 侧准备
wrangler login
wrangler hyperdrive create orbit-pg --connection-string="<Supabase 事务池连接串 :6543>"
#    把返回 id 填入 wrangler.jsonc 的 hyperdrive[0].id（当前是 TODO 占位）

# 3) secrets + 发布
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
pnpm deploy:cf
```

本地预览 Worker（Hyperdrive 直连本地 PG）：`pnpm preview:cf`。完整手册（含 health/ready 探针、体积限制与风险表）见 [docs/03-deployment.md](docs/03-deployment.md)。

## 工程实践（可核对）

- **可复现的构建门**：CI（`.github/workflows/ci.yml`）强制执行 `pnpm lint` + `pnpm typecheck` + `pnpm test` + `pnpm build`，另有一个 postgres:17 job 连跑两次 `pnpm db:migrate` 验证迁移幂等；本地实测 `pnpm build` 成功，路由表共 9 条（8 个页面条目 + 1 个 `/api/[[...route]]` 通配），`npx tsc --noEmit` 通过。
- **数据证据**：`scripts/seed-demo.mjs` 可直接复现 8 公司 / 12 联系人 / 13 商机 / 备注·任务·收藏；截图见 [docs/screenshots](docs/screenshots)（演示数据快照）。
- **单元测试**：`pnpm test`（vitest）覆盖 zod schema 契约、API 错误解析、queryKey 失效矩阵、认证 fail-fast、格式化与记录映射；workspace 隔离有独立验收脚本 `pnpm verify:tenancy`（需启动 dev server；双租户 A/B + 跨租户 404 + 角色 403）；E2E（Playwright）列为 Roadmap；文档中的能力均以代码路径为准，未实现项统一列在 Roadmap。
- **兼容性备注**：TypeORM 1.x 的 OR 数组查询（`src/server/services/search.service.ts` 注释）、cmdk 在服务端过滤场景关闭本地过滤（`src/components/ui/command.tsx` 注释）。

## Roadmap（P1/P2）

- 视图能力：列宽拖拽 / 列显隐 / 多条件筛选 / 批量选择与批量操作 / 视图配置持久化
- 分析能力：时间范围与负责人维度筛选、阶段停留时长分布（漏斗/赢单率/输单原因已实现）
- 数据能力：CSV 导入导出、JSONB customFields 字段元数据表
- 业务能力：客户公海、商机审批流、设置页（当前无 `/settings`）
- 平台能力：workspace 隔离已实现 → 成员管理/邀请 UI、Supabase RLS 纵深防御、Playwright E2E、Workers 免费档体积优化
