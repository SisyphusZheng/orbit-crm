# Starter 扩展：以合同台账为例

本例记录仓库内合同模块的实际接线，供二次开发者定位改动。它不是独立发布的组件包，也不是外部开发者验收报告。

## 公共组件的输入与边界

| 组件 | 输入与输出 | 当前边界 |
| --- | --- | --- |
| `DataTable` | 传 columns、当前页 data、total、page、pageSize、sorting，以及翻页和排序回调；可传搜索、加载/错误、行点击和新增操作。输出用户事件给调用方。 | 服务端负责筛选、排序和分页；列显隐与密度只存在本地视图，不持久化。 |
| `EntityFormField` | 接收 label、required、error 和 render 函数；向控件提供 id、required、aria-invalid、aria-describedby。 | 调用方必须把提供的属性传给实际输入控件，校验和提交由表单负责。 |
| `Sheet` / `SheetContent` / `SheetTitle` / `SheetDescription` | 调用方控制 open 与关闭回调，并组合标题、说明和内容插槽。 | 现有 Radix 组件提供抽屉交互；调用方负责可访问名称、内容与业务动作。公司和合同分别组装。 |
| `Badge` | 接收 children 和视觉 variant。 | 业务容器决定文字和状态映射；商机阶段与合同状态均使用。 |
| `RecordSheet` | targetType、targetId、onClose、可选 onEdit；自行请求详情并装配记录子区。 | 当前类型只覆盖公司、联系人、商机，内部含业务 API 分支；合同使用单独 `ContractSheet`，不能宣称其已支持任意实体。 |
| `StageChip` | 接收 PipelineStage，渲染阶段徽章。 | 与 CRM 管道数据形状绑定；合同状态使用 `ContractStatusBadge`。 |
| `RecordTimeline` | 接收 targetType 和 targetId，查询并展示活动。 | 依赖现有 TargetType 与活动 API；合同尚未接入该通用时间线。 |

## 接线地图

1. 数据库：`src/server/db/migrations/004_contracts.sql` 定义表、同工作区关联和约束；`src/server/entities/contract.ts` 定义实体，并在 `src/server/db/entities.ts` 注册。执行 `pnpm db:migrate`，不要依赖运行时自动建表。
2. 服务与接口：`src/server/domain/contract.ts` 定义合同请求体校验和状态规则，`src/server/api/schemas.ts` 定义列表查询校验。工作区范围内的数据操作在 `src/server/services/contract.service.ts`，合同接口在 `src/server/api/routes/contracts.ts`，由 `src/server/api/app.ts` 注册。公司和商机删除时也会检查合同引用。
3. 页面：`src/app/(app)/contracts/page.tsx` 组合通用表格；`src/components/contracts/` 放合同详情、表单、签署与状态显示；`src/components/layout/sidebar.tsx` 注册入口，`src/lib/query-keys.ts` 注册缓存键。
4. 验证：先跑迁移两次、类型检查与单测，再验证创建、编辑、签署、关联约束和跨工作区拒绝；演示种子/重置边界可在全新专用回归库执行 `pnpm verify:demo-safety`。

当前公共层仍需手工注册实体、路由、导航和查询键。记录抽屉、阶段与时间线领域容器仍绑定 CRM 类型；底层 Sheet、Badge 与 EventList 提供实体无关的展示组合；新增模块不能只放一个文件就自动接入。

## 独立克隆演练：合同草稿增加归档编号

2026-12-02，Codex 在 `051b047` 的干净克隆中给合同增加了可选的「归档编号」。演练覆盖数据库升级、请求体校验、详情序列化和浏览器读写。以下步骤用于独立二开。拿到参考补丁的读者也可以在准备旧数据后，用 `git apply --check /path/to/orbit-contract-archive-051b047.patch` 核对适用性，再用 `git apply` 对照实现。此记录为代理实测，仍待未参与项目的开发者独立操作并计时。

### 先准备上一版数据

从含有 `051b047` 的本地仓库克隆。使用专用 PostgreSQL 测试库，并在增加示例迁移前写入一条旧合同。

```bash
git clone --no-local --no-checkout /path/to/orbit-crm orbit-archive-demo
cd orbit-archive-demo
git checkout --detach 051b047
git status --porcelain
pnpm install --frozen-lockfile  # 已缓存完整依赖时可加 --offline

createdb orbit_demo_archive_s4
export DATABASE_URL=postgres://localhost:5432/orbit_demo_archive_s4
export DATABASE_SSL=false ORBIT_DEMO_DATABASE_NAME=orbit_demo_archive_s4
pnpm db:migrate
pnpm db:seed

psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" <<'SQL'
INSERT INTO public.companies (id, "workspaceId", name)
VALUES ('2d667708-ac70-43e2-8e9a-8d8023ac7be0',
        '00000000-0000-4000-8000-0000000000aa', '归档演练客户');
INSERT INTO public.contracts (id, "workspaceId", "companyId", number, name)
VALUES ('68e501d2-461d-4362-93de-e40c52206ae1',
        '00000000-0000-4000-8000-0000000000aa',
        '2d667708-ac70-43e2-8e9a-8d8023ac7be0', 'ARCHIVE-LEGACY', '旧合同归档演练');
SQL
```

`--offline` 使用已有的 pnpm 本地缓存。迁移到 013 时，旧合同的 `revision` 为 1，数据库里还没有 `archiveNumber` 列。

### 接入数据库、接口和界面

1. 新建 `src/server/db/migrations/014_contract_archive_number.sql`。可空列让旧合同在升级后直接读到 `null`。

   ```sql
   ALTER TABLE public.contracts ADD COLUMN "archiveNumber" varchar(80);
   ```

2. 在 `src/server/entities/contract.ts` 的 `Contract` 中对齐列名、长度和可空性。

   ```ts
   @Column({ type: 'varchar', length: 80, nullable: true })
   archiveNumber: string | null;
   ```

3. 在 `src/server/domain/contract.ts` 的 `contractFields` 加入下面的字段。新增和编辑都复用此处。PATCH 省略字段会保留原值，传 `null`、空字符串或纯空白会清空，超长值返回 400。

   ```ts
   archiveNumber: z.string().trim().max(80, '归档编号最多 80 字')
     .transform((value) => value || null).nullable().optional(),
   ```

4. 在 `src/server/services/contract.service.ts` 的 `getContract` 中解构并显式返回 `archiveNumber`。新增和编辑服务通过既有草稿字段写入逻辑处理它，继续使用工作区查询、事务和版本检查。详情 API 提供此字段，写入 API 仍返回 `id` 和 `revision`。
5. 在 `src/components/contracts/contract-record.tsx` 的 `ContractDetail` 加入 `archiveNumber: string | null`。在 `contract-draft-dialog.tsx` 的 `Fields` 加入 `archiveNumber: string`，初值设成 `detail?.archiveNumber ?? ''`。表单现有的 `safeParse` 会读取展开的字段。

   ```tsx
   <EntityFormField label="归档编号" className="sm:col-span-2" error={errors.archiveNumber?.message}>
     {(attrs) => <Input {...attrs} maxLength={80} {...form.register('archiveNumber')} />}
   </EntityFormField>
   ```

6. 在 `src/components/contracts/contract-sheet.tsx` 的详情字段数组加一项 `{ label: '归档编号', value: detail.archiveNumber ?? '—' }`。保持详情查询键和保存后刷新逻辑，保存和刷新浏览器都从数据库重新读取。
7. 在 `src/server/domain/contract.test.ts` 覆盖前后空白裁剪、80 字边界、显式清空和 PATCH 省略字段。此次修改涉及上述八个源码及测试文件，复用了原有路由、导航、表单组件和查询键。

归档编号沿用草稿版本和签署锁定规则。编辑会推进 `revision`，已有条款批准按新版本重新判断，签署后编辑返回 409。只改 TypeORM 实体会漏掉生产迁移，只改请求体校验会漏掉详情返回，只加表单输入会被严格 schema 拒绝。保留 `EntityFormField` 传给 `Input` 的属性，让标签和校验反馈指向实际控件。

### 在生产构建中复跑

```bash
pnpm db:migrate
pnpm db:migrate
pnpm lint
pnpm test
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL='' \
  NEXT_PUBLIC_SUPABASE_ANON_KEY='' pnpm build
pnpm typecheck
APP_ENV=development SUPABASE_URL='' SUPABASE_PUBLISHABLE_KEY='' SUPABASE_SERVICE_ROLE_KEY='' \
  NEXT_TELEMETRY_DISABLED=1 pnpm start --hostname 127.0.0.1 --port 41057
```

在独立终端先请求 `/api/ready`，再用 Google Chrome 打开 `/contracts?record=68e501d2-461d-4362-93de-e40c52206ae1`。旧合同详情先显示「—」。编辑补录一个编号，保存、刷新并重新打开，核对值仍在。创建新合同并选择「归档演练客户」，写入含前后空白的编号，保存后核对去掉空白。再次编辑换一个编号，刷新核对，再留空保存并核对详情和 API 分别显示「—」和 `null`。用当前版本 PATCH 其他字段时，省略归档编号应保留原值。完成签署后，详情仍可读取归档编号，编辑入口关闭。

演练使用播种生成的第二个身份在 `empty-demo` 下访问默认工作区的合同。将 `contract_id` 设为刚创建的合同 ID，以下两次请求应返回 404，首次创建的记录只在所属工作区可见。

```bash
contract_id='替换为新合同的 ID'
base=http://127.0.0.1:41057
workspace_b=00000000-0000-4000-8000-0000000000b1
actor_b=00000000-0000-4000-8000-0000000000c1
curl -sS -o /dev/null -w '%{http_code}\n' "$base/api/contracts/$contract_id" \
  -H "X-Workspace-Id: $workspace_b" -H "X-Debug-Profile-Id: $actor_b"
curl -sS -o /dev/null -w '%{http_code}\n' -X PATCH "$base/api/contracts/$contract_id" \
  -H "X-Workspace-Id: $workspace_b" -H "X-Debug-Profile-Id: $actor_b" \
  -H 'Content-Type: application/json' -d '{"revision":1,"archiveNumber":"跨区改写"}'
BASE_URL="$base" pnpm verify:contracts
```

### 实测耗时和验收边界

环境为 macOS arm64、Node.js 26.14.0、pnpm 12.3.4、Next.js 16.4.6、PostgreSQL 17.12 和 Google Chrome 158.0.8127.37。数据库和应用均在本机，Chrome 采用 390px 视口。计时从克隆开始，到扩展在生产构建上首次通过 Chrome 验收，共 **5 分 06 秒**。它包括阅读本地说明、写变更、修正测试夹具和自动验证，不含指南编写时间。部分命令并行执行，分项耗时各按实际墙钟记录。

| 实测命令 | 墙钟耗时 | 结果 |
| --- | ---: | --- |
| `git clone --no-local --no-checkout` | 0.367 秒 | 随后检出 `051b047`，工作树为空 |
| `pnpm install --offline --frozen-lockfile` | 2.585 秒 | 锁文件安装通过，下载 0 个包 |
| `pnpm db:migrate`（旧结构）和 `pnpm db:seed` | 0.227 秒、0.142 秒 | 旧结构迁移到 013，可插入上一版合同 |
| `pnpm db:migrate`（014）及再次执行 | 0.090 秒、0.086 秒 | 旧合同新增列为 `null`，再次执行无待迁移 |
| `pnpm lint`、`pnpm test`、`pnpm typecheck` | 8.066 秒、2.109 秒、6.580 秒 | 18 个测试文件、102 项测试通过 |
| `pnpm build` | 13.282 秒 | 生产构建通过 |
| `BASE_URL=http://127.0.0.1:41057 node scripts/verify-archive-dryrun.mjs` | 7.419 秒 | 临时脚本按上述步骤操控真实 Chrome，核对保存和刷新，并验证跨区 404 与签后 409 |
| `BASE_URL=http://127.0.0.1:41057 pnpm verify:contracts` | 0.359 秒 | 原合同回归通过，此项在总计之后执行 |

## 本地客户旅程演示数据

按 README 完成专用演示库迁移、播种并启动服务后，在另一终端运行：

```bash
pnpm exec playwright install --only-shell chromium
BASE_URL=http://127.0.0.1:3000 ORBIT_DEMO_DATABASE_NAME=orbit_demo_local pnpm demo:journey --reset
```

该命令会先核对本地服务确实连接 `.env.local` 中指定的演示库，然后**重置 default 与 empty-demo 的业务记录**并使用浏览器准备固定的“海岳制造 演示”。重跑会再次重置这两个工作区，其他工作区不属于演示数据。不要对真实工作区运行。浏览器运行失败后修复错误并重跑；初始化及部分前置数据由脚本和 API 写入，并非人工操作。

打开合同台账中的“海岳年度合同 演示”，进入客户履约。示例以本地开发用户 Dev User 兼任销售和实施角色；包含交接退回与修订、上线和客户验收凭据、价值回访，随后续约年费从 12 万降为 10 万，并为无锡厂签署 4 万扩容。签约后在当前统计日查看生效年费 14 万、累计续约缩减 2 万和扩容在谈金额 0 元。日期与统计口径由脚本生成，时间变化后应重新核验，不代表真实客户使用成效。流程录像若开启 `CRM_JOURNEY_VIDEO_DIR` 只录制浏览器段，线索及首单初始化通过 API 完成。

## 时间线展示与可选本地模型

`EventList` 只接收已排序的事件：每行 `id`、`title`，可选 `time`、`icon` 与 `detail`；可选 `empty` 由调用方提供。原记录时间线负责活动查询、相对时间和重试；纪要建议处理记录负责查询、版本与原文说明。两者保持各自业务数据模型，容器单独处理加载与错误，长中文和手机宽度使用可换行内容。列表不承诺排序或请求数据，调用方负责两者。

可选本地模型配置 `ORBIT_LOCAL_AI_URL` 与 `ORBIT_LOCAL_AI_MODEL`，前者指向本机兼容 chat-completions 格式的完整 HTTP(S) 地址，只接受 localhost / 127.0.0.1 / ::1，不允许凭据或查询参数。两项都未设置时使用手工或模拟模式；模型超时或结果不合格时退回人工整理。本地 mock 和模拟回放不证明任何实际模型、飞书测试组织或外网服务已联通。
