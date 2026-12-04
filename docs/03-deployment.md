# 部署手册（Cloudflare Workers · 非 Vercel 路线）

> 选型：**OpenNext（@opennextjs/cloudflare）+ Cloudflare Workers + Hyperdrive → Supabase PostgreSQL**
> 适配已就位：`wrangler.jsonc` / `open-next.config.ts` / `src/server/db/runtime-config.ts`（Hyperdrive binding 自适应）
> 兼容性：`@opennextjs/cloudflare@1.20.18` 的 peer 要求 `next >=16.4.5`，本项目 16.4.6（以 package.json / lockfile 为准）
> 状态说明：本文描述**目标部署形态与已验证的部分**；未在仓库内留下可复现脚本的步骤（如 workerd 冒烟）不作为"已验证"结论。

## Orbit 公网实例

[打开登录页](https://orbit-crm.freemanzheng.workers.dev/login)。当前实例使用东京区域的独立 Supabase 项目。目标账号中的 Hyperdrive 连接专用数据库角色，关闭 SQL 结果缓存。Worker 通过 publishable key 核验用户令牌。客户端角色对 CRM 的 public schema 没有使用权限，13 项应用迁移已登记。

2026-12-03 用公网 Chrome 验证邮箱密码表单、静态资源和主题初始化，health、ready 均返回 200，匿名访问 me、companies 均返回 401。正式工作区拥有者待指定。专用面试账号已验证成功登录和演示区内的业务读写。会话续期和国内目标网络另验。

维护此实例时，在仓库根目录执行以下命令。配置文件只含公开的客户端参数、账号与绑定标识；数据库密码由 Hyperdrive 保存。新建自己的实例请使用后面的通用部署步骤。

```sh
export NEXT_PUBLIC_SUPABASE_URL="$(node -p "require('./wrangler.production.json').vars.NEXT_PUBLIC_SUPABASE_URL")"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="$(node -p "require('./wrangler.production.json').vars.NEXT_PUBLIC_SUPABASE_ANON_KEY")"
export NEXT_PUBLIC_ALLOW_SIGNUP=false
pnpm exec opennextjs-cloudflare build
pnpm exec wrangler deploy --config wrangler.production.json
```

### 面试演示账号

面试官使用单独提供的邮箱和密码登录。所有人的操作都保存在同一个虚构工作区，可以从线索页新建自己的练习记录。

- [查看星屿精工的完整履约和续扩容记录](https://orbit-crm.freemanzheng.workers.dev/contracts/646e4260-aedd-422e-94ab-ac3e823fdfae/lifecycle?workspace=ab52125a-cb1f-401b-aa6b-3cd15783a879)。首年 12 万元，续签 10 万元，独立扩容 4 万元。按续约生效日统计已生效年费合计 14 万元。
- [认领云栈材料的练习线索](https://orbit-crm.freemanzheng.workers.dev/leads?workspace=ab52125a-cb1f-401b-aa6b-3cd15783a879&record=344f81c6-4a0f-46a6-af3a-d7e531f1de1e)。转成商机后建合同，交接时选择自己为实施负责人并选择客户联系人。要当场练续约，可将首期合同到期日设在未来 30 天内。

运行时的 `DEMO_PROFILE_ID` 与 `DEMO_WORKSPACE_ID` 将该身份限定在演示区。它可以签署和续约，工作区创建、成员邀请、对外发邮件及调用外部模型受限。凭据由项目维护者单独交付。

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
Supabase PostgreSQL（Direct connection，端口 5432）
```

**为什么 Hyperdrive**：Workers 无法维持长驻 TCP 连接池；Hyperdrive 在边缘为每请求建短连接并池化到源站，正好匹配 Serverless + Postgres 的拓扑。

## 前置条件

1. **专用 Supabase 项目**：Project URL、publishable key、数据库密码
2. **Cloudflare 账号**：`wrangler login`
3. 本项目依赖已装：`@opennextjs/cloudflare`、`wrangler`

## 部署步骤

### 0. 构建期环境变量（最容易踩的坑）

`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` 会被 Next.js **内联进客户端 bundle**，
必须在 `opennextjs-cloudflare build` / `next build` 的**构建环境**里注入：

```bash
export NEXT_PUBLIC_SUPABASE_URL='https://<ref>.supabase.co'
export NEXT_PUBLIC_SUPABASE_ANON_KEY='sb_publishable_...'
```

保留 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 这个构建变量名，填项目的 publishable key，也兼容原有的 anon key。构建完成后，运行时变量只会影响服务端。 [Supabase API 密钥](https://supabase.com/docs/guides/getting-started/api-keys)

### 1. 生产数据库 schema（硬前置）

在专用 Supabase 项目建表之前，打开 Dashboard 的 **Data API** 集成页面，关闭 **Enable Data API**。Orbit 通过 Hono、TypeORM 和 Hyperdrive 以 PostgreSQL 连接读写 CRM 表，Supabase Auth 通过独立的认证接口处理登录和会话。CRM 表的工作区权限由 Orbit API 执行，迁移没有为 Supabase Data API 配置对应的 RLS 策略。关闭 Data API 后继续使用 Supabase Auth 和 PostgreSQL 连接。 [关闭 Data API](https://supabase.com/docs/guides/api/securing-your-api#disable-the-data-api) · [Supabase Auth 架构](https://supabase.com/docs/guides/auth/architecture)

若共用项目必须保留 Data API，仅公开独立的 API schema，将包含 CRM 表的 `public` 移出公开 schema。清理 `anon`、`authenticated`、`service_role` 和 `PUBLIC` 对 CRM 对象的有效授权，并调整迁移角色的默认授权，保留 Orbit 的 SQL 连接账号所需权限。检查可公开访问的视图和 RPC，确保它们也无法读写 CRM 数据。发布前分别验证 REST 与 GraphQL 的访问边界。 [Supabase API 权限指南](https://supabase.com/docs/guides/api/securing-your-api) · [GraphQL 权限](https://supabase.com/docs/guides/graphql/security)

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
- 本地开发同样禁用 `synchronize`，启动前运行迁移；迁移执行记录在 `public.schema_migrations`，对于无迁移记录的旧库，先备份并逐文件核对 schema；例如只确认到 003 时，运行 `node scripts/db-migrate.mjs --baseline-through=003_workspace_relationships.sql` 登记到 003，再运行 `pnpm db:migrate` 执行其余迁移。不要登记未经核对的迁移。
- 部署前用 `psql "<连接串>" -c "\dt public.*"` 核对 Orbit 表。执行 001 至 013 后，Orbit 在 `public` 中创建 26 张表，加上 `schema_migrations` 共 27 张。Supabase 自己管理的 schema 和项目内其他对象另计。

### 2. 取 Supabase 直连字符串

在 Supabase 项目的 Connect 面板复制 **Direct connection** 字符串，格式如下。

```
postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres
```

Hyperdrive 负责连接池。为让成员权限和商机状态在写入后及时可见，创建绑定时禁用 SQL 查询结果缓存。 [Cloudflare 的 Supabase 连接指南](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/) · [Hyperdrive 的连接和缓存说明](https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/)

### 3. 创建 Hyperdrive 并回填 id

```bash
wrangler login
wrangler hyperdrive create orbit-pg \
  --connection-string="<Supabase Direct connection>" \
  --caching-disabled
```

把返回的 `id` 填入 `wrangler.jsonc` 的 `hyperdrive[0].id`（替换 `TODO_CREATE_HYPERDRIVE_THEN_REPLACE`）。
**未回填 id 就部署，Worker 拿不到数据库连接**。`localConnectionString` 仅用于本地 `wrangler dev`，是占位凭据。

### 4. 配置运行时 secrets / vars

```bash
# Supabase Auth 运行时配置
wrangler secret put SUPABASE_URL                  # 服务端运行时读取（项目 URL）
wrangler secret put SUPABASE_PUBLISHABLE_KEY      # 同一项目的 publishable key
# 其他服务端配置
wrangler secret put ALLOW_SIGNUP                  # 可选，默认 false（注册关闭）
wrangler secret put RESEND_API_KEY          # 可选
wrangler secret put RESEND_WEBHOOK_SECRET   # 可选
wrangler secret put INBOUND_SECRET          # 可选
wrangler secret put INBOUND_WORKSPACE_ROUTES # 启用入站时填写小写收件地址到工作区 UUID 的 JSON 对象

# 公开变量（运行时可用的服务端副本；前端仍需构建期注入，见步骤 0）
#   wrangler.jsonc → vars.NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY
```

服务端使用 `auth.getUser(token)` 核验用户 JWT。已有部署可以继续使用仅供服务端的 `SUPABASE_SERVICE_ROLE_KEY`，两项都设置时优先使用 `SUPABASE_PUBLISHABLE_KEY`。 [Supabase 服务端认证客户端示例](https://supabase.com/docs/reference/javascript/auth)

> 生产 Worker 使用 Supabase Auth，保持 `APP_ENV` 未配置或为 `production`，`ALLOW_DEV_BYPASS` 未配置。
> 本地 workerd 预览通过 `.dev.vars` 的 `APP_ENV=development` 使用固定开发用户。

首位演示账号可在**独立的演示 Supabase 项目**中创建。管理员在 Supabase Auth 创建邮箱密码账号后，将其真实用户 UUID 作为 `auth_user_id` 传给下面的 SQL。先执行数据库迁移，并为演示库准备虚构数据。

```sql
BEGIN;

INSERT INTO public.profiles (id, email, "createdAt")
SELECT id, email, now()
FROM auth.users
WHERE id = :'auth_user_id'::uuid AND email IS NOT NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.memberships (id, "workspaceId", "userId", role, "createdAt")
SELECT gen_random_uuid(), w.id, p.id, 'owner', now()
FROM public.workspaces w
JOIN public.profiles p ON p.id = :'auth_user_id'::uuid
WHERE w.slug = 'default'
ON CONFLICT ("userId", "workspaceId") DO NOTHING;

COMMIT;
```

使用 `psql` 执行这段 SQL 时传入 `-v auth_user_id=<用户 UUID> -v ON_ERROR_STOP=1`。首次登录后用 `GET /api/workspaces` 验证该账号的工作区和角色。

### 5. 构建与发布

先构建候选并检查 Wrangler 输出的 `Total Upload`。Workers Free 和 Paid 的未压缩 bundle 上限均为 64 MiB，`gzip` 数值只供参考。 [Cloudflare Worker 体积限制](https://developers.cloudflare.com/workers/platform/limits/#worker-size)

```bash
pnpm exec opennextjs-cloudflare build
pnpm exec wrangler deploy --dry-run
pnpm deploy:cf      # = opennextjs-cloudflare build && deploy
```

### 6. 本地预览 Worker

```bash
cp .dev.vars.example .dev.vars   # APP_ENV=development，仅本地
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
- [ ] 目标库已按顺序执行所有迁移，再跑一次没有待执行项
- [ ] 使用公开项目密钥和普通登录身份检查 Supabase REST、GraphQL，确认两者均无法直接读写 CRM 表；Orbit 登录和应用 API 验收通过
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
| TypeORM 在 workerd 可用 | 本地已验证 | workerd 通过本地 Hyperdrive 绑定连接临时 PostgreSQL，已验证健康、就绪、仪表盘和入站 webhook。云端绑定和账号仍待验收 |
| Worker 上传体积 | 官方上限已核对，当前候选待测 | Free/Paid 均为 64 MiB，以未压缩的 `Total Upload` 为准。2026-11-24 本地 dry-run 记录为 9,252.77 KiB，发布前重测 |
| 免费档运行能力 | ⏳ 待实测 | 使用实际账号验证 Hyperdrive 连接和 Workers 运行限额 |
| `wrangler` 自带 workerd | ✅ 已收敛 | 不再使用 `file:/tmp/*.tgz` 本机路径依赖，workerd 由 wrangler 依赖提供（lockfile 可复现） |
| `pnpm run` 前需 install | ⚠️ 注意 | 若 `node_modules` 与 lockfile 不同步，`pnpm lint/build` 会先触发一次自动安装（可能联网下载约 40MB 的 workerd 平台包）；先跑一次 `pnpm install` 可避免卡住 |

## 关键工程发现：Workers 的 TCP socket 与请求绑定

在 workerd 中排障发现：pg 连接池**跨请求复用连接必然拿到死连接**——Cloudflare Workers 的 TCP socket（`cloudflare:sockets`）与创建它的那次请求绑定，请求结束 socket 即被回收；第一个请求之后的所有查询都会挂起直到超时。

**正确模式（已实现，src/server/db/data-source.ts）**：数据源生命周期 = 单次请求——Hono 中间件每请求 `createRequestDataSource()` 注入 `c.set('db')`，`finally` 中 `destroy()`；连接配置（含 Hyperdrive binding 解析）只解析一次。这与 Cloudflare 官方 Hyperdrive 示例"每请求建池"一致。

**本地模拟的一个额外坑**：miniflare 的 Hyperdrive 本地模拟对第二个 TCP 连接可能挂起，与真实 Hyperdrive 行为不同——排查时先区分"本地模拟抖动"与"运行时约束"（真实约束是 socket 生命周期）。

**依赖注记**：workerd 平台二进制由 `wrangler` 依赖树提供（pnpm optionalDependencies 按平台选择）；不要将平台二进制以 `file:` 本地路径写入 devDependencies，否则其他机器/CI 无法安装。

## 已知取舍

- Workers 上无法用本地文件系统/长驻定时器 → 后台任务（如未来加邮件轮询）应改用 **Cloudflare Queues/Cron Triggers**。
- `synchronize` 在所有环境被禁用 → schema 演进必须走 `src/server/db/migrations/*.sql` + `pnpm db:migrate`。
- 工作区权限由成员关系和 Orbit API 查询控制，复合外键约束关键记录的关联归属。按步骤 1 限制 Supabase Data API 的直接访问。
- 迁移必须按编号顺序执行；生产库禁止手工改表，schema 变更一律新增迁移文件。

## 从旧版本升级

本地 PostgreSQL 17 测试中，004 库升级到 013 后保留了旧合同和 13 条商机。旧商机的负责人可以为空，新增加的需求、交接和信号在未录入时为空，不会虚构历史。若旧库已有 `schema_migrations`，备份后直接 `pnpm db:migrate`。没有迁移记录的旧库必须逐项核对已有 schema，再使用 `node scripts/db-migrate.mjs --baseline-through=004_contracts.sql` 仅登记已核实的 001–004，然后运行迁移。不要对不匹配的 schema 盲目 baseline。

先以 PostgreSQL 客户端备份，再恢复到**另一个全新数据库**演练（示例中的两个变量须指向不同库）：

```bash
pg_dump -Fc "$DATABASE_URL" -f orbit-before-upgrade.dump
createdb orbit_restore_check
pg_restore --exit-on-error -d "$RESTORE_DATABASE_URL" orbit-before-upgrade.dump
# 核对旧记录、迁移记录和关键页面后，再对目标库执行迁移。
```

恢复演练使用独立数据库。备份文件保存于仓库之外。
