# Starter 扩展：以合同台账为例

本例记录仓库内合同模块的实际接线，供二次开发者定位改动。它不是独立发布的组件包，也不是外部开发者验收报告。

## 公共组件的输入与边界

| 组件 | 输入与输出 | 当前边界 |
| --- | --- | --- |
| `DataTable` | 传 columns、当前页 data、total、page、pageSize、sorting，以及翻页和排序回调；可传搜索、加载/错误、行点击和新增操作。输出用户事件给调用方。 | 服务端负责筛选、排序和分页；列显隐与密度只存在本地视图，不持久化。 |
| `EntityFormField` | 接收 label、required、error 和 render 函数；向控件提供 id、required、aria-invalid、aria-describedby。 | 调用方必须把提供的属性传给实际输入控件，校验和提交由表单负责。 |
| `DetailSheet` | 接收 open、onClose 和 children 插槽；关闭时调用 onClose。 | 管理抽屉根组件；标题、内容、动作及辅助确认由调用方装配。公司记录与合同详情均使用。 |
| `StatusBadge` | 接收 label 和 Badge 的视觉 variant，渲染标签。 | 由业务容器决定文字和状态映射；商机阶段与合同状态均使用。 |
| `RecordSheet` | targetType、targetId、onClose、可选 onEdit；自行请求详情并装配记录子区。 | 当前类型只覆盖公司、联系人、商机，内部含业务 API 分支；合同使用单独 `ContractSheet`，不能宣称其已支持任意实体。 |
| `StageChip` | 接收 PipelineStage，渲染阶段徽章。 | 与 CRM 管道数据形状绑定；合同状态使用 `ContractStatusBadge`。 |
| `RecordTimeline` | 接收 targetType 和 targetId，查询并展示活动。 | 依赖现有 TargetType 与活动 API；合同尚未接入该通用时间线。 |

## 接线地图

1. 数据库：`src/server/db/migrations/004_contracts.sql` 定义表、同工作区关联和约束；`src/server/entities/contract.ts` 定义实体，并在 `src/server/db/entities.ts` 注册。执行 `pnpm db:migrate`，不要依赖运行时自动建表。
2. 服务与接口：`src/server/domain/contract.ts` 放状态规则，`src/server/services/contract.service.ts` 做工作区范围内的数据操作，`src/server/api/routes/contracts.ts` 定义接口；`src/server/api/app.ts` 注册路由，`src/server/api/schemas.ts` 管理输入校验。公司、商机删除也需处理合同引用冲突。
3. 页面：`src/app/(app)/contracts/page.tsx` 组合通用表格；`src/components/contracts/` 放合同详情、表单、签署与状态显示；`src/components/layout/sidebar.tsx` 注册入口，`src/lib/query-keys.ts` 注册缓存键。
4. 验证：先跑迁移两次、类型检查与单测，再验证创建、编辑、签署、关联约束和跨工作区拒绝；演示种子/重置边界可在全新专用回归库执行 `pnpm verify:demo-safety`。

当前公共层仍需手工注册实体、路由、导航和查询键。详情抽屉、阶段与时间线尚未形成实体无关接口；新增模块不能只放一个文件就自动接入。

## 一次仓库内消费尝试

2026-12-02，在 `/tmp/orbit-starter-consumer` 的独立源码副本中，将合同表的“合同编号”列标题改为“合同编号（内部）”。重新同步源码后，该页面的 ESLint 和全项目类型检查通过；此操作由项目参与者完成，未测外部开发者接入耗时。小改动仅存在临时副本，未写入产品代码。正式 S4 仍需另一位使用者从新工作区独立完成接入和计时。
