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
2. 服务与接口：`src/server/domain/contract.ts` 放状态规则，`src/server/services/contract.service.ts` 做工作区范围内的数据操作，`src/server/api/routes/contracts.ts` 定义接口；`src/server/api/app.ts` 注册路由，`src/server/api/schemas.ts` 管理输入校验。公司、商机删除也需处理合同引用冲突。
3. 页面：`src/app/(app)/contracts/page.tsx` 组合通用表格；`src/components/contracts/` 放合同详情、表单、签署与状态显示；`src/components/layout/sidebar.tsx` 注册入口，`src/lib/query-keys.ts` 注册缓存键。
4. 验证：先跑迁移两次、类型检查与单测，再验证创建、编辑、签署、关联约束和跨工作区拒绝；演示种子/重置边界可在全新专用回归库执行 `pnpm verify:demo-safety`。

当前公共层仍需手工注册实体、路由、导航和查询键。记录抽屉、阶段与时间线领域容器仍绑定 CRM 类型；底层 Sheet、Badge 与 EventList 提供实体无关的展示组合；新增模块不能只放一个文件就自动接入。

## 一次仓库内消费尝试

2026-12-02，在 `/tmp/orbit-starter-consumer` 的独立源码副本中，将合同表的“合同编号”列标题改为“合同编号（内部）”。重新同步源码后，该页面的 ESLint 和全项目类型检查通过；此操作由项目参与者完成，未测外部开发者接入耗时。小改动仅存在临时副本，未写入产品代码。正式 S4 仍需另一位使用者从新工作区独立完成接入和计时。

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
