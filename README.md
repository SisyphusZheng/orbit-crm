# Orbit CRM

可二开的 B2B 全栈 Starter，以销售客户旅程为示例，覆盖线索认领与转化、商机推进、合同签署、实施交接、客户验收、价值回访及续约扩容。项目参考 [Twenty CRM](https://github.com/twentyhq/twenty) 的交互范式，使用 Next.js、React、Hono、TypeORM 与 PostgreSQL 独立实现。

[公网登录](https://orbit-crm.freemanzheng.workers.dev/login) · [客户旅程浏览器实录（73 秒，001–010 本地快照）](docs/demo/orbit-customer-journey.mp4) · [基础商机流程视频（旧版，67 秒）](docs/demo/orbit-crm-demo.mp4) · [简历与面试材料](docs/05-portfolio.md) · [界面截图](docs/screenshots) · [架构说明](docs/02-architecture.md) · [Starter 扩展示例](docs/06-starter-extension.md)

![Orbit CRM 仪表盘，使用虚构演示数据](docs/screenshots/01-dashboard.png)

**工作区边界**由成员关系、角色检查和带工作区条件的业务查询实现。关键业务引用受同工作区复合外键约束。支持工作区创建、切换和邀请链接；成员权限与业务数据按工作区检查。真实 Supabase 登录与邀请邮件送达尚待外部实测，Supabase RLS 和完整成员管理界面仍未完成。仓库提供用于演示和验证的虚构数据。

工作区默认时区为 `Asia/Shanghai`，管理员可设置有效的 IANA 时区。任务与仪表盘的到期口径、合同和客户履约的业务日期、纪要日期及信号复查日期按工作区时区计算；纯日历日期保持原日期，带时刻的旧任务按工作区时区换算。使用信号的观测时间仍是实际时间点。

本地全旅程的准备命令、演示角色与统计日口径见 [客户旅程演示](docs/06-starter-extension.md#本地客户旅程演示数据)。该流程会重置指定演示工作区。

## 功能总览

| 模块 | 说明 |
| --- | --- |
| 线索与客户旅程 | 线索认领、移交、幂等转化；商机关联采购角色与有出处的需求；合同签署、交接退回/接单、上线、客户验收、价值回访、续约与独立扩容。 |
| 公司 / 联系人 | 完整 CRUD，公司 1:N 联系人，联系人随公司联动 |
| 商机管道 | 七阶段看板支持拖拽流转、乐观更新和失败回滚。看板加载最新 200 条，超出时显示总数，可切换到分页表格 |
| 记录详情 | 右侧抽屉：字段网格 + 备注 + 任务 + 邮件 + **统一时间线**（所有变更落 `activities` 事件流） |
| 任务 | 到期日、状态流转、独立任务与挂载任务两类；今天/逾期以工作区业务日计算 |
| 邮件 | 出站经 Resend（未配置 key 时降级为落库模拟，不真实外发）；入站经 Cloudflare Email Worker 转发，按 SMTP 信封收件地址映射工作区，再匹配该工作区的发件人联系人；状态回调回写 delivered/bounced |
| 仪表盘 | 工作区关键指标、阶段金额分布、近 6 个月趋势、重点商机；复盘包含赢单率、进行中阶段的商机存量分布、平均阶段停留时长、平均关闭周期和输单原因 |
| ⌘K 命令面板 | 跨公司/联系人/商机全局搜索 + 页面跳转 |
| 收藏 | 侧边栏直达；详情页 `?record=<id>` 进 URL，链接可分享 |
| 工作区隔离 | 按工作区成员关系授权；界面支持创建、切换工作区与生成邀请链接，核心关联使用复合外键。成员完整管理界面和 RLS 尚未完成。 |
| 认证 | Supabase Auth（邮箱密码 + JWT 校验）；未配置时本地开发直通（仅非生产）。认证 + workspace membership 授权（无成员用户 403） |

更多截图：[docs/screenshots](docs/screenshots)（看板、记录抽屉、命令面板、任务、登录、公司与联系人列表）。
> 截图基于**虚构演示数据**（浅色主题，2026-12）。

## 架构

```
浏览器（React 19 + shadcn/ui + TanStack Table / dnd-kit / recharts / react-hook-form）
   │ fetch /api/*（自动附 Supabase JWT · 统一错误解析）
Next.js Route Handler  app/api/[[...route]]
   └─ Hono：workspace 中间件（JWT → profiles → membership → workspace 上下文，X-Workspace-Id 可覆盖）
        └─ 路由模块 + 认证/限流/日志 + zod 校验 + 统一错误
             └─ Service 层（workspace-scoped 查询 + 审计事件 + 事务级联清理）
                  └─ TypeORM 实体与 SQL 管理的业务表
                       └─ PostgreSQL（开发：本地 PG；生产：Supabase 仅换连接串）
```

关键决策（详见 [docs/02-architecture.md](docs/02-architecture.md)）：

- **Hono 而非 Server Actions**：API 层与 UI 框架解耦——中间件体系、统一错误、路由组合；Hono 可整体迁往 Workers/Bun，为独立部署留路。
- **前后端同源校验**：`src/server/api/schemas.ts` 一份 zod 定义，服务端 `zValidator` 校验、前端表单 resolver 复用；请求体/查询参数白名单 + 参数化 ILIKE + 路径 `:id` uuid 守卫（非法 404）。
- **审计与级联**：实体创建/更新/阶段流转/删除统一写 `activities`（时间线按时间归并）；删除时在事务内级联清理多态关联（备注/任务/收藏/邮件），时间线保留作历史痕迹。
- **阶段即数据**：`pipeline_stages` 是表不是枚举——看板列、阶段徽章、图表颜色全部由该表驱动。
- **已知限制**：[docs/02-architecture.md §7](docs/02-architecture.md) 列明当前取舍（migrations 流程、删除审计、customFields 仅 DB 层预留、完整角色管理未完成等）及演进路径。

## 快速开始

以下使用 CI 的 Node.js 24、pnpm 12.3.4 和 PostgreSQL 17；需要 Git 与可运行的 Docker。可先用 `node --version`、`pnpm --version`、`docker --version` 检查。示例使用独立目录、容器和新数据库；若目录、容器名或端口已占用，请选择新的名称和端口，并同步修改 `.env.local` 中的连接串。不要指向已有数据或真实数据库。

从已有 Orbit 仓库运行下面的命令，将本地候选分支 `codex/orbit-local-lifecycle` 克隆到一个新目录。克隆和源分支应指向同一提交。

```bash
orbit_source=$(git rev-parse --show-toplevel)
cd "$(mktemp -d)"
git clone --no-local --single-branch --branch codex/orbit-local-lifecycle "$orbit_source" orbit-starter
cd orbit-starter
git rev-parse HEAD
git -C "$orbit_source" rev-parse codex/orbit-local-lifecycle
# 两行提交 ID 应一致；如分支继续更新，请以要验收的提交为准
git status --short       # 新克隆应为空
pnpm install --frozen-lockfile
cp .env.example .env.local
```

**从离线包上手。** 已拿到 `.bundle` 的试用者可以在空目录运行 `git clone --branch codex/orbit-local-lifecycle /path/to/orbit.bundle orbit-starter`。进入 `orbit-starter`，用 `git rev-parse HEAD` 与交付方提供的提交 ID 对照，再按上面的命令安装依赖、复制环境示例。离线包提供 Git 源码及历史，首次安装仍需可用的依赖源或已填充的 pnpm 缓存。

启动新建的 PostgreSQL 17 容器，等待就绪，再执行迁移和演示播种。示例配置已对应以下端口和数据库；确认 shell 没有另外导出指向其他库的 `DATABASE_URL`（环境变量优先于 `.env.local`）。

```bash
docker run --name orbit-demo-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=orbit_demo_local -p 55432:5432 -d postgres:17
# 等待输出 accepting connections；也可重复此命令直到成功
docker exec orbit-demo-pg pg_isready -U postgres -d orbit_demo_local
docker exec orbit-demo-pg psql -U postgres -d orbit_demo_local -c 'SHOW server_version'
pnpm db:migrate
ORBIT_DEMO_DATABASE_NAME=orbit_demo_local pnpm db:seed
pnpm dev # http://localhost:3000
```

未配置 Supabase 时，在浏览器进入本地开发演示。默认工作区包含虚构样例。要验证空白工作区和首次编辑：

1. 点击左上角当前工作区，选择“新建工作区”，填写名称并点击“创建并进入”。新工作区只有默认商机阶段，业务记录为空。
2. 在“公司”点击“新建公司”，填写虚构名称并创建；在列表中点击该公司的“编辑”，修改名称并保存。刷新页面，确认修改仍在。
3. 在启动 `pnpm dev` 的终端按 Ctrl+C；停止并重启刚创建的容器：`docker stop orbit-demo-pg`，然后 `docker start orbit-demo-pg`。待 `pg_isready` 成功后再次运行 `pnpm dev`。回到同一浏览器标签，确认选中刚创建的工作区和编辑后的公司；若重新打开了浏览器，从工作区菜单重新选择它。

可以为以上步骤单独记录首次使用者的真实耗时；目前没有独立新使用者的计时记录。容器停止或重启不会删除其数据，删除容器会删除数据。重复播种保留已有记录；重置会清空指定演示库中 default 和 empty-demo 的业务数据：`ORBIT_DEMO_DATABASE_NAME=orbit_demo_local pnpm db:reset`。先核对目标和备份，其他工作区保留；不要对真实数据使用演示库。

### 本地候选与升级

本地 PostgreSQL 17 测试中，004 库升级到 013 后保留了旧合同和 13 条商机；旧商机的负责人可以为空，新增加的需求、交接和信号在未录入时为空，不会虚构历史。若旧库已有 `schema_migrations`，备份后直接 `pnpm db:migrate`；没有迁移记录的旧库必须逐项核对已有 schema，再使用 `node scripts/db-migrate.mjs --baseline-through=004_contracts.sql` 仅登记已核实的 001–004，然后运行迁移。不要对不匹配的 schema 盲目 baseline。

先以 PostgreSQL 客户端备份，再恢复到**另一个全新数据库**演练（示例中的两个变量须指向不同库）：

```bash
pg_dump -Fc "$DATABASE_URL" -f orbit-before-upgrade.dump
createdb orbit_restore_check
pg_restore --exit-on-error -d "$RESTORE_DATABASE_URL" orbit-before-upgrade.dump
# 核对旧记录、迁移记录和关键页面后，再对目标库执行迁移。
```

本地实测包括空库迁移、004 升级、隔离库备份恢复、双租户和浏览器客户旅程；模型适配测试使用本地 mock，飞书卡片回放是模拟。真实 Supabase 登录、实际模型、飞书测试组织与外网部署仍待授权后验证。备份文件可能含敏感数据，应保存于安全位置，不加入仓库。

### 接入 Supabase（生产形态）

复制 `.env.example` 为 `.env.local` 并填写：

```
DATABASE_URL=<Supabase 连接串>
DATABASE_SSL=true
NEXT_PUBLIC_SUPABASE_URL=<项目 URL>          # 客户端构建期注入
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key> # 客户端构建期注入，保留现有变量名
SUPABASE_URL=<项目 URL>                      # 服务端运行时读取（与上面同一个 URL）
SUPABASE_PUBLISHABLE_KEY=<publishable key>   # 服务端运行时读取
```

要点：

- `NEXT_PUBLIC_*` 是**构建期**变量（Next.js 会内联进客户端 bundle），CI/构建机必须提前注入；运行时才设置对前端无效。
- 服务端用 `auth.getUser(token)` 核验用户会话，优先读取 `SUPABASE_PUBLISHABLE_KEY`。既有部署可继续用 `SUPABASE_SERVICE_ROLE_KEY`。生产环境需要运行时 URL 和至少一种密钥，缺少配置时业务 API 和就绪检查返回 503。
- **注册默认关闭**（服务端 `ALLOW_SIGNUP=false`，前端展示由 `NEXT_PUBLIC_ALLOW_SIGNUP` 控制）：新账号需先预置 `profiles` 行或显式开启注册，见 docs/03。
- **最小多租户**：认证回答「你是谁」，membership 回答「你能看哪个 workspace」；邀请链接和成员移交已提供；完整角色管理 UI 与 RLS 仍未完成（见顶部工作区边界）。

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
| `pnpm verify:tenancy --strict` | 本地双工作区验收；有跳过项即失败 |
| `pnpm verify:demo-safety` | 在全新专用 `orbit_demo_*_regression` 数据库中验证播种与重置边界；会写入数据 |
| `pnpm verify:journey` | 本地专用测试库的浏览器验收：同一客户从线索到合同、交接、回访、续约与扩容；会写入虚构数据 |
| `pnpm verify:workspace` | 本地专用演示库与浏览器验收工作区新建、切换、撤权和深链；需要 BASE_URL 与 DATABASE_URL |
| `pnpm verify:deal-flow` | Playwright 验证新建商机、拖入输单、刷新后保留阶段与活动，以及保存失败回滚 |
| `pnpm db:reset` | 清空两个演示工作区的业务数据并重灌（需要明确指定专用演示库） |

## 部署（Cloudflare Workers，非 Vercel 路线）

OpenNext + Workers + Hyperdrive → Supabase PG：

```bash
# 0) 构建期变量（NEXT_PUBLIC_* 必须在这时注入）
export NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=...

# 1) 在专用 Supabase 项目关闭 Data API，再迁移目标库
DATABASE_URL="<目标库连接串>" pnpm db:migrate

# 2) Cloudflare 侧准备
wrangler login
wrangler hyperdrive create orbit-pg --connection-string="<Supabase Direct connection>" --caching-disabled
#    把返回 id 填入 wrangler.jsonc 的 hyperdrive[0].id（当前是 TODO 占位）

# 3) secrets + 发布
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_PUBLISHABLE_KEY
pnpm deploy:cf
```

本地预览 Worker（Hyperdrive 直连本地 PG）：`pnpm preview:cf`。完整手册（含 health/ready 探针、体积限制与风险表）见 [docs/03-deployment.md](docs/03-deployment.md)。

## 工程实践（可核对）

- **可复现的构建门**：CI（`.github/workflows/ci.yml`）强制执行 `pnpm lint` + `pnpm typecheck` + `pnpm test` + `pnpm build`，另有 PostgreSQL 17 作业连续执行两次迁移，并运行关联约束检查、双工作区验收和浏览器验收。
- **数据证据**：`scripts/seed-demo.mjs` 可直接复现 8 公司 / 12 联系人 / 13 商机 / 备注·任务·收藏；截图见 [docs/screenshots](docs/screenshots)（演示数据快照）。
- **单元测试**：`pnpm test`（vitest）覆盖 zod schema 契约、API 错误解析、queryKey 失效矩阵、认证 fail-fast、格式化与记录映射；workspace 隔离有独立验收脚本 `pnpm verify:tenancy`（需启动 dev server；双租户 A/B + 跨租户 404 + 角色 403）。
- **兼容性备注**：TypeORM 1.x 的 OR 数组查询（`src/server/services/search.service.ts` 注释）、cmdk 在服务端过滤场景关闭本地过滤（`src/components/ui/command.tsx` 注释）。

## Roadmap（P1/P2）

- 视图能力：列宽拖拽 / 列显隐 / 多条件筛选 / 批量选择与批量操作 / 视图配置持久化
- 分析能力：时间范围与负责人维度筛选、阶段停留时长分布、基于流转历史的阶段转化率
- 数据能力：CSV 导入导出、JSONB customFields 字段元数据表
- 业务能力：客户公海、商机审批流、设置页（当前无 `/settings`）
- 平台能力：完善成员角色管理、Supabase RLS 纵深防御、Workers 免费档体积优化
