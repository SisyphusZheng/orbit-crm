# 部署手册（Cloudflare Workers · 非 Vercel 路线）

> 选型：**OpenNext（@opennextjs/cloudflare）+ Cloudflare Workers + Hyperdrive → Supabase PostgreSQL**
> 适配已就位：`wrangler.jsonc` / `open-next.config.ts` / `src/server/db/runtime-config.ts`（Hyperdrive binding 自适应）
> 兼容性：`@opennextjs/cloudflare@1.20.18` 的 peer 要求 `next >=16.4.5`，本项目 16.4.6（以 package.json / lockfile 为准）
> 状态说明：本文描述**目标部署形态与已验证的部分**；未在仓库内留下可复现脚本的步骤（如 workerd 冒烟）不作为"已验证"结论。

## 目标架构

```
用户浏览器
   ↓ HTTPS
Cloudflare Workers（OpenNext 适配的 Next.js，nodejs_compat）
   ├─ 静态资源：Workers Assets（.open-next/assets）
   ├─ 页面/API：Worker 主入口（.open-next/worker.js）
   │     └─ Hono API ─ TypeORM ─ pg 驱动
   └─ Hyperdrive（边缘连接池）
         ↓
Supabase PostgreSQL（事务池连接串，端口 6543）
```

**为什么 Hyperdrive**：Workers 无法维持长驻 TCP 连接池；Hyperdrive 在边缘为每请求建短连接并池化到源站，正好匹配 Serverless + Postgres 的拓扑。

## 前置条件

1. **Supabase 项目**：Project URL / anon key / service role key / 数据库密码
2. **Cloudflare 账号**：`wrangler login`
3. 本项目依赖已装：`@opennextjs/cloudflare`、`wrangler`

## 部署步骤

### 0. 构建期环境变量（最容易踩的坑）

`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` 会被 Next.js **内联进客户端 bundle**，
必须在 `opennextjs-cloudflare build` / `next build` 的**构建环境**里注入：

```bash
export NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
export NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
pnpm deploy:cf
```

> 只写进 `wrangler.jsonc` 的 `vars` 或运行时 secret 对已经打包的前端无效。服务端敏感值（service role key、Resend key 等）才走 `wrangler secret put`。

### 1. 生产数据库 schema（硬前置）

Workers 上 `synchronize` 永远为 false，业务表必须由迁移创建：

```bash
# 对目标库执行 SQL 迁移（幂等；迁移文件位于 src/server/db/migrations/*.sql）
DATABASE_URL="<目标库连接串>" pnpm db:migrate
# 幂等自检：再跑一次应输出「没有待执行迁移」并以 0 退出
DATABASE_URL="<目标库连接串>" pnpm db:migrate
```

- **迁移顺序**：`scripts/db-migrate.mjs` 按文件名排序执行 —— `001_init.sql`（基础 schema）→ `002_workspaces.sql`（workspaces/memberships + 9 张业务表加 `workspaceId` + 存量数据回填默认工作区）→ 后续 `003_*.sql`。已发布迁移禁止改名/插队；schema 变更一律新增编号文件。
- **工作区初始化**：`002` 创建 `slug='default'` 的默认工作区并把全部存量数据回填；开发直通用户（`00000000-0000-0000-0000-000000000000`）成为 owner。新工作区通过 `POST /api/workspaces` 创建，自动种 7 个默认管道阶段。
- **无成员用户 403**：认证成功但没有 `memberships` 记录的用户访问任何业务端点返回 403（注册默认关闭，需先建 membership）；`X-Workspace-Id` 指向非本人工作区同样 403。
- 迁移文件由本地库 `pg_dump --schema-only --no-owner --no-privileges` 生成，纳入仓库，禁止手改生产库。
- 本地开发仍用 `synchronize`（仅 `NODE_ENV !== 'production'`），两者 schema 必须保持一致；迁移执行记录在 `public.schema_migrations`，已有 schema 的库可用 `node scripts/db-migrate.mjs --baseline` 仅登记不执行。
- 部署前自检：`psql "<连接串>" -c "\dt"` 应看到 13 张表：companies/people/opportunities/pipeline_stages/notes/tasks/activities/favorites/emails（9 张业务表）+ `workspaces` / `memberships` / `profiles` + `schema_migrations`。

### 2. 取 Supabase 事务池连接串

`Project Settings → Database → Connection pooling`，复制 **Transaction pooler** 连接串（端口 **6543**），形如：

```
postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
```

> 用 6543 而非 5432：Hyperdrive 需要事务级池化（pooler 直连模式不兼容会话特性）。

### 3. 创建 Hyperdrive 并回填 id

```bash
wrangler login
wrangler hyperdrive create orbit-pg \
  --connection-string="<上面的 6543 连接串>"
```

把返回的 `id` 填入 `wrangler.jsonc` 的 `hyperdrive[0].id`（替换 `TODO_CREATE_HYPERDRIVE_THEN_REPLACE`）。
**未回填 id 就部署，Worker 拿不到数据库连接**。`localConnectionString` 仅用于本地 `wrangler dev`，是占位凭据。

### 4. 配置运行时 secrets / vars

```bash
# 服务端敏感值（secret）
wrangler secret put SUPABASE_URL                  # 服务端运行时读取（项目 URL）
wrangler secret put SUPABASE_SERVICE_ROLE_KEY
wrangler secret put ALLOW_SIGNUP                  # 可选，默认 false（注册关闭）
wrangler secret put RESEND_API_KEY          # 可选
wrangler secret put RESEND_WEBHOOK_SECRET   # 可选
wrangler secret put INBOUND_SECRET          # 可选

# 公开变量（运行时可用的服务端副本；前端仍需构建期注入，见步骤 0）
#   wrangler.jsonc → vars.NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY
```

> Workers 生产环境 `NODE_ENV=production`，**开发直通自动失效**，认证强制走 Supabase Auth（设计使然，见 docs/02 §4）。
> 本地 workerd 预览的反例：OpenNext 在 workerd 中强制 `NODE_ENV=production`，因此本地预览用 `.dev.vars` 的 `ALLOW_DEV_BYPASS=true` 显式开启直通；**生产部署绝不设置该变量**。

### 5. 构建与发布

```bash
pnpm deploy:cf      # = opennextjs-cloudflare build && deploy
```

发布前建议先看体积（免费档限额见风险表）：

```bash
npx wrangler deploy --dry-run
```

### 6. 本地预览 Worker

```bash
cp .dev.vars.example .dev.vars   # ALLOW_DEV_BYPASS=true，仅本地
pnpm preview:cf                  # workerd 本地运行，http://localhost:8787
```

## 健康检查

部署后先探活，再验业务：

```bash
curl -s https://<worker-domain>/api/health    # → {"ok":true}（进程存活）
curl -s https://<worker-domain>/api/ready     # → {"ok":true}（数据库 SELECT 1 探活，无认证）
```

- `/api/health` 与 `/api/ready` 注册在所有业务中间件之前，不经过认证与数据库连接池创建，可直接被 uptime 监控使用。
- 若探活失败：先看 `wrangler tail`，常见原因是 Hyperdrive id 未回填、数据库连接串错误或迁移未执行。

## 验收清单

- [ ] `GET /api/health` 返回 `{"ok":true}`
- [ ] `GET /api/ready` 返回 `{"ok":true}`（数据库可达）
- [ ] 目标库已执行 `pnpm db:migrate`（001→002 顺序），13 张表存在；再跑一次为 no-op
- [ ] `GET /api/workspaces` 返回当前用户可访问工作区与角色（owner/admin/member）
- [ ] 无 membership 用户访问业务端点 → 403；`X-Workspace-Id` 指向非本人工作区 → 403
- [ ] 本地 `pnpm verify:tenancy`（需 dev server）全 PASS：A 有数据 / B 为空 / 跨租户 404 / 角色闸门
- [ ] 登录页邮箱密码注册/登录走通（Supabase Auth；`NEXT_PUBLIC_*` 为构建期注入）
- [ ] 公司/联系人列表加载（验证 Hyperdrive 查询）
- [ ] 看板拖拽换列持久化（验证写路径 + 审计事件）
- [ ] ⌘K 搜索返回结果
- [ ] API 校验失败时返回统一 `{"error": "..."}`（zod 校验经统一 hook）

## 风险与验证阶梯

| 风险 | 状态 | 说明 |
| --- | --- | --- |
| OpenNext 对 Next 16 的支持 | ✅ 依赖层面成立 | peerDeps `>=16.4.5`，本项目 16.4.6 |
| pg 驱动在 Workers 可用 | ✅ 官方支持 | Cloudflare 官方文档含 node-postgres + Hyperdrive 指南（nodejs_compat） |
| TypeORM 在 workerd 可用 | ⏳ 待部署实测 | 本地曾手工冒烟通过，但仓库无自动化脚本可复现；以真实 `wrangler deploy` + 冒烟为准 |
| **Worker 体积超限** | ⚠️ 高风险 | 实测 `.open-next/server-functions/default` 未压缩 31MB（gzip 估算 ≈6.2MB），超过免费档小体积限额；上线前必须 `wrangler deploy --dry-run` 实测，超限则拆包/动态 import 或升付费档 |
| 免费档限额 | ⏳ 待实测 | Hyperdrive/Workers 免费档可用性以账号与体积实测为准 |
| `wrangler` 自带 workerd | ✅ 已收敛 | 不再使用 `file:/tmp/*.tgz` 本机路径依赖，workerd 由 wrangler 依赖提供（lockfile 可复现） |
| `pnpm run` 前需 install | ⚠️ 注意 | 若 `node_modules` 与 lockfile 不同步，`pnpm lint/build` 会先触发一次自动安装（可能联网下载约 40MB 的 workerd 平台包）；先跑一次 `pnpm install` 可避免卡住 |

## 关键工程发现：Workers 的 TCP socket 与请求绑定

在 workerd 中排障发现：pg 连接池**跨请求复用连接必然拿到死连接**——Cloudflare Workers 的 TCP socket（`cloudflare:sockets`）与创建它的那次请求绑定，请求结束 socket 即被回收；第一个请求之后的所有查询都会挂起直到超时。

**正确模式（已实现，src/server/db/data-source.ts）**：数据源生命周期 = 单次请求——Hono 中间件每请求 `createRequestDataSource()` 注入 `c.set('db')`，`finally` 中 `destroy()`；连接配置（含 Hyperdrive binding 解析）只解析一次。这与 Cloudflare 官方 Hyperdrive 示例"每请求建池"一致。

**本地模拟的一个额外坑**：miniflare 的 Hyperdrive 本地模拟对第二个 TCP 连接可能挂起，与真实 Hyperdrive 行为不同——排查时先区分"本地模拟抖动"与"运行时约束"（真实约束是 socket 生命周期）。

**依赖注记**：workerd 平台二进制由 `wrangler` 依赖树提供（pnpm optionalDependencies 按平台选择）；不要将平台二进制以 `file:` 本地路径写入 devDependencies，否则其他机器/CI 无法安装。

## 已知取舍

- Workers 上无法用本地文件系统/长驻定时器 → 后台任务（如未来加邮件轮询）应改用 **Cloudflare Queues/Cron Triggers**。
- `synchronize` 在生产被禁用 → schema 演进必须走 `src/server/db/migrations/*.sql` + `pnpm db:migrate`。
- 最小多租户：workspace 隔离在应用层实现（membership + `workspaceId` 查询注入），无 RLS 第二道防线；成员管理/邀请 UI、记录级权限未完成（见 docs/02 §3/§4）。
- 迁移必须按编号顺序执行；生产库禁止手工改表，schema 变更一律新增迁移文件。
