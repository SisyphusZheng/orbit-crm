# CRM 仿照目标评估

> 日期：2026-11-21（2026-11-23 修订）
> 技术栈约束：React + Next.js + TypeScript + shadcn/ui · Hono · TypeORM · PostgreSQL（Supabase）
> 能力状态与 [docs/04-business-flows.md](04-business-flows.md) 的状态列保持一致。

## 一、结论

| 角色 | 对象 | 用途 |
| --- | --- | --- |
| **主仿照目标** | **Twenty CRM**（61.3k★，AGPL-3.0） | 功能范围 + 界面布局 + 交互范式（表格/看板/命令面板） |
| 数据模型参考 | Attio | objects / attributes / records / lists 四层思想 |
| 功能清单参考 | HubSpot CRM 免费版 | 模块完整性对照表 |
| 范式补充（P2） | 国产 CRM（纷享销客/销售易/悟空） | 客户公海、商机审批流等中国特色功能 |

本项目对齐的不是 Twenty 的功能表全量，而是**一条可讲解、可验收、可演进的最小主链**：建档 → 商机流转 → 跟进 → 成交/输单复盘。当前已实现**最小多租户切片**（workspace 隔离，见 §二）：业务数据按工作区隔离、删除操作有角色闸门；成员邀请 UI、RLS 等列为 Roadmap。定位是“参考 Twenty 的范式独立重建一条 CRM 主链”，而不是“功能对齐 Twenty”。

## 二、产品定位与边界（本次补全）

### 2.1 目标用户与场景

- **目标用户**：5–50 人 B2B 销售团队（SaaS / 软件 / 企业服务）中的**销售负责人 + 一线销售**。
- **要解决的核心问题**：客户档案散落、商机阶段不透明、跟进靠记忆、复盘没有数据。
- **核心流程**：建档（公司/联系人）→ 商机流转（7 阶段管道）→ 跟进（备注/任务/邮件/时间线）→ 成交/输单复盘。
- **当前交付状态**：建档已实现；流转已实现；跟进已实现（限制：无任务负责人/到期提醒/邮件线程）；复盘已实现（本迭代新增：赢单率/阶段分布/平均阶段停留/平均成交周期/输单原因分布，指标口径见 docs/04 §三）。

### 2.2 多租户边界（最小切片：workspace 隔离，已实现）

- **数据隔离**：9 张业务表（companies / people / opportunities / notes / tasks / activities / favorites / emails / pipeline_stages）都挂 `"workspaceId"`；API 通过 `X-Workspace-Id` 选择工作区，缺省取当前用户第一个 membership；无 membership → 403，跨租户按 id 取记录 → 404。实现路径：`src/server/middleware/workspace.ts`、`src/server/services/*`（查询/写入按 workspaceId 过滤）、迁移 `002_workspaces.sql` 回填工作区，`003_workspace_relationships.sql` 为联系人和商机的四组引用增加含 `workspaceId` 的复合外键。
- **角色闸门（最小）**：owner / admin / member 三档；删除公司/联系人/商机仅 owner|admin，member 403；其余写操作 member 允许。角色在 workspace 级，无记录级 owner 权限。
- **默认与验收工作区**：迁移创建 `slug='default'` 默认工作区（存量数据回填目标，dev 用户 owner）；`scripts/seed-demo.mjs` 另建 `slug='empty-demo'` 空工作区（租户 B owner），`scripts/verify-tenancy.mjs` 用 A/B 双身份验证 9 组端点、跨租户 404、member 403/owner 成功、dashboard 新字段。
- **仍是演示/切片形态**：无成员邀请 UI、无设置页、无 RLS（读取由应用层授权控制，关键关联由复合外键补充约束）；注册默认关闭（`ALLOW_SIGNUP` 默认 false），未登记 profiles 的新 auth 用户 403（`src/server/middleware/auth.ts`）。
- 验收命令：`APP_ENV=development pnpm dev` + `node scripts/verify-tenancy.mjs`。

### 2.3 明确不做（当前阶段）

| 不做项 | 理由 |
| --- | --- |
| 客户公海 / 线索池 | 需要成员分配规则与跨工作区数据流转，当前切片不具备；先把主链做深 |
| 商机审批流 | 同上，且与“最小闭环”目标不符 |
| 多币种 | 演示场景统一人民币，投入产出低 |
| 移动端 | 优先桌面端演示与设计完成度 |
| 邮件序列 / 日历 / 企微集成 | 工作量大；邮件单点已足够支撑差异化叙事，日历/企微列为规划 |
| 自定义对象 / 字段引擎 | 自定义对象不做；自定义字段引擎列为规划（仅既有实体上的自定义字段，`customFields` JSONB 已在表结构预留） |

### 2.4 与 Twenty 的关系与差异化

- **参考的部分**：侧边栏 + 表格 + 看板 + 命令面板的交互范式、数据驱动的 `pipeline_stages`、记录抽屉 + 时间线；独立实现，不复制代码（AGPL-3.0 下参考功能与交互合规）。
- **可讲的差异化**：① Resend 出站 + Cloudflare Email Routing 入站的邮件全链路，差异点在「provider 级、无需成员自有邮箱/IMAP 配置」，实现含 svix 验签、入站共享密钥、按 SMTP 信封收件地址确定工作区，再在该工作区匹配发件人并挂到时间线；与 Twenty 官方文档（docs.twenty.com，2026-11-23 核对）一致：其支持 Gmail/Microsoft OAuth + IMAP/SMTP/CalDAV + 多邮箱；本项目的差异点是 provider 级链路（无需成员自有邮箱/IMAP 配置），代价是无线程/附件存储/日历；② Cloudflare Workers + Hyperdrive + TypeORM 单请求 DataSource 的部署解法（`src/server/db/data-source.ts`、docs/03）。
- **明示借鉴范围**：⌘K、收藏、时间线、阶段看板与 Twenty 思路一致，本项目为独立实现，未复制其代码（AGPL-3.0 下参考功能与交互合规）。

### 2.5 验收口径

- **功能完善**：README「功能总览」8 条 + 主链四步（复盘指标本迭代已补齐）；文档与代码一致性以 docs/04 的状态列为准。
- **效果美观**：截图与设计系统（docs/screenshots、设计层改造）。
- **解释力**：每条能力可点到代码路径；不出现“标 ✅ 但代码不存在”的承诺。
- **多租户验收**：`node scripts/verify-tenancy.mjs`（A/B 双租户隔离、角色闸门、dashboard 新字段），见 §2.2。

## 三、评分（1–5）

> 以下评分是对**候选仿照目标**的评估，不是本项目得分。

| 候选 | 功能完整度 | UI 可仿照性 | 实现难度(高=难) | 技术栈契合 | 总体推荐 |
| --- | :-: | :-: | :-: | :-: | :-: |
| **Twenty** | 5 | 5 | 3 | **5** | ★★★★★ 主目标 |
| Attio | 5 | 5 | 5 | 3 | ★★★★ 参考 |
| Frappe CRM | 4 | 4 | 3 | 2（Vue/Python） | ★★★ 参考 |
| HubSpot / Zoho | 5 | 3 | 5 | 3 | ★★ 清单参考 |
| 悟空 CRM | 3 | 2 | 3 | 1（PHP） | ★ 范式参考 |

## 四、核心理由

**为什么选 Twenty 作为主仿照目标**

1. **技术栈同源**：Twenty 服务端 = NestJS + **TypeORM** + PostgreSQL，前端为 React 系。本项目可将其领域模型与仓储设计平移到 TypeORM，在 Hono + Next.js 上独立重建。
2. **UI 适配 shadcn/ui**：Notion/Airtable 风格（侧边栏 + 表格视图 + 看板 + 命令面板 ⌘K），全部可用 shadcn/ui + Tailwind + TanStack Table + dnd-kit 自然复刻，是“效果美观”的最佳性价比路线。
3. **功能边界清晰**：公司 / 联系人 / 商机管道 / 表格与看板视图 / 备注 / 任务 / 时间线 / 收藏 / 全局搜索——体量适中，能在保持闭环完整的前提下控制实现范围。
4. **合规**：AGPL-3.0 允许参考功能与交互；本项目全部为独立实现，不复制其代码。

**其他候选的取舍**

- **Attio**：其 objects/attributes 机制是 CRM 数据建模的业界标杆，但完整自定义对象引擎工作量过大。策略：固定实体（Company/Person/Opportunity）+ `JSONB customFields` 预留演进，方向是 Attio 式弹性模型的渐进式路径。
- **Frappe CRM**：UI 现代但生态为 Vue + Python，代码不可迁移，仅作 UI 次级参考。
- **国产范式**：客户公海（公私海流转）、商机审批、企业微信集成是国产 CRM 用户强期待，欧美 CRM 没有。但在当前最小切片（无成员管理 UI/分配规则）下没有实现前提，因此明确列入“不做”，不写进能力清单。

## 五、MVP 范围与当前交付状态

| 优先级 | 模块 | 当前状态 |
| --- | --- | --- |
| **P0** | Supabase Auth（邮箱密码 + JWT；workspace 隔离、注册默认关闭） | 已实现 |
| **P0** | 最小多租户（workspaceId 隔离 + X-Workspace-Id + membership 校验 + 删除角色闸门） | 已实现（成员邀请 UI/RLS 未做） |
| **P0** | 公司 / 联系人（CRUD + 1:N 关系 + 商机表单联动） | 已实现 |
| **P0** | 商机管道（7 阶段数据驱动看板 + 拖拽 + 乐观更新） | 已实现 |
| **P0** | 表格视图（排序 / 分页 / 搜索 / 列显隐 / 密度） | 已实现：排序、分页、搜索、列显隐、行密度（视图偏好不持久化）；**多条件筛选 / 列宽拖拽 / 批量操作未实现（Roadmap）** |
| **P0** | 记录详情 + 统一时间线 | 已实现（抽屉已拆分为 notes/tasks/emails/timeline 子组件） |
| **P0** | 仪表盘 KPI + 图表 + 复盘指标（赢单率/阶段分布/平均阶段停留/平均成交周期/输单原因） | 已实现 |
| **P0** | ⌘K 命令面板（跨公司/联系人/商机搜索 + 导航） | 已实现（快捷动作未做） |
| **P0** | 收藏 | 已实现 |
| **P1** | 任务 / 备注完整 CRUD | 部分实现：备注仅新增（API 有 DELETE，UI 未接，无 PATCH）；任务可建/勾选/删除（任务页），改期/改标题的 UI 未接（PATCH 接口已支持） |
| **P1** | 视图配置持久化 | 规划 |
| **P1** | 批量操作 | 规划 |
| **P1** | CSV 导入导出 | 规划 |
| **P2** | JSONB 自定义字段 | 规划（数据库层已预留） |
| **P2** | 客户公海 / 商机审批流 | 规划（当前切片下明确不做；需成员分配 UI） |
| **P2** | 成员管理 / 邀请 UI、Supabase RLS 纵深 | 规划 |
| **P2** | 邮件序列 | 规划 |
| 工程 | 生产迁移（migrations + db-migrate） | 已实现（`src/server/db/migrations/` 下的 001–003 及 `scripts/db-migrate.mjs`） |
| 工程 | 测试 / CI | 已实现（GitHub Actions 静态检查、构建、单元测试、迁移、租户验收与 Playwright 商机流程） |

## 六、来源

- [Twenty 官网](https://twenty.com) / [GitHub twentyhq/twenty](https://github.com/twentyhq/twenty) / [Key features 文档](https://docs.twenty.com/getting-started/key-features)
- [Twenty 架构综述（cubic.dev）](https://www.cubic.dev/wikis/twentyhq/twenty) / [代码走读（pyshine）](https://pyshine.com/Twenty-Metadata-Engine-Source-Tour) / [repo review（codeline）](https://www.codeline.co/thoughts/repo-review/2024/twenty-open-source-crm)
- [Attio 数据模型](https://attio.com/help/academy/introduction/customizing-objects) / [Attio objects 解读](https://www.automationjinn.com/blog/attio-custom-objects-data-model)
- [Frappe CRM GitHub](https://github.com/frappe/crm)
