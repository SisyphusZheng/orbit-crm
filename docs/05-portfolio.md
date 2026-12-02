# Orbit CRM · 求职材料

Orbit CRM 面向小型 B2B 销售团队，串起客户建档、商机流转、跟进记录和成交复盘。演示库中的公司、联系人、交易与邮件均为虚构数据。

## 简历项目条目

**Orbit CRM｜B2B 销售工作台｜Next.js、React、TypeScript、Hono、PostgreSQL**

- 实现公司、联系人和商机管理，使用 dnd-kit 构建七阶段销售看板，支持拖拽流转、乐观更新与保存失败后的界面回滚。
- 在同一 PostgreSQL 事务中维护商机阶段、关闭时间、输单原因和活动事件，关联记录时间线与仪表盘的赢单率、阶段分布和输单原因统计。
- 实现基于工作区成员关系的 API 授权，使用复合外键约束商机和联系人的引用归属，并把数据库约束检查、双工作区验收和 Playwright 商机流程加入 CI。

按本人实际承担的工作选取两到三条。面试可在相关提交、页面交互和服务代码之间切换。演示库的记录数只用于说明流程可复现。

## 60–90 秒演示

[观看 67 秒 MP4](demo/orbit-crm-demo.mp4)。视频实录使用本地临时 PostgreSQL 和虚构演示数据，字幕列出每一步的业务动作。

| 时间 | 屏幕动作 | 讲解 |
| --- | --- | --- |
| 0–12 秒 | 打开公司列表和任意演示公司详情 | 销售从公司记录查看联系人与跟进信息。 |
| 12–28 秒 | 从看板新建一条商机，关联公司，设置金额及商务谈判阶段 | 商机、公司与阶段是有归属的业务数据，阶段由管道表提供。 |
| 28–47 秒 | 把卡片拖到输单列，选择原因并提交 | 拖拽触发流转请求，关闭字段和事件随事务提交。 |
| 47–62 秒 | 打开刚关闭的商机，查看阶段及时间线 | 时间线保留阶段变化，刷新后状态由 API 重新加载。 |
| 62–75 秒 | 回到仪表盘，查看阶段分布和输单原因 | 阶段分布统计当前在各阶段的商机数，输单原因用于复盘。 |

现场演示前，用独立 PostgreSQL 演示库执行 `pnpm db:migrate` 和 `ORBIT_DEMO_DATABASE_NAME=<专用库名> pnpm db:seed`，然后用本地开发身份启动服务。录制脚本会创建和关闭一条商机，每次录制请使用新的演示库。

安装项目依赖后，可使用已安装的 FFmpeg 和以下命令重新录制。

```bash
pnpm exec playwright install chromium ffmpeg
BASE_URL=http://127.0.0.1:3000 node docs/demo/capture.mjs docs/demo/orbit-crm-demo.mp4
```

如使用已安装的 Chrome，可为录制命令增加 `PLAYWRIGHT_CHANNEL=chrome`。

## 面试追问

| 追问 | 回答线索 | 可展示的证据 |
| --- | --- | --- |
| 为什么当天任务曾经漏显示？ | 先分页再筛选会漏掉后面的记录；改为先按到期条件筛选，再分页。在隔离新工作区放 50 条较早到期任务及第 51 条当天任务，第一页 50 条，当天筛选命中第 51 条；逾期明细和仪表盘均为 50。 | [任务服务](../src/server/services/task.service.ts)、[验收记录](../tasks/todo.md) |
| 为什么把阶段建成数据表？ | 看板按阶段位置排列，阶段名称、颜色和终态标记来自管道定义。新工作区拥有自己的初始阶段。 | [管道实体](../src/server/entities/pipeline-stage.ts)、[工作区服务](../src/server/services/workspace.service.ts) |
| 拖拽保存失败会发生什么？ | 前端先更新查询缓存，失败时恢复到移动前快照，再重新读取服务端数据。本地 Chrome 流程注入保存失败并检查卡片回到原阶段。 | [看板页面](../src/app/(app)/deals/page.tsx)、[Playwright 验收](../scripts/verify-deal-flow.mjs) |
| 怎么保证状态和活动记录一致？ | 服务层将商机阶段更新及对应活动写入同一事务，终态字段由后端统一维护。 | [商机服务](../src/server/services/opportunity.service.ts)、[事务执行器](../src/server/db/executor.ts) |
| 如何选工作区，如何证明隔离？ | 请求先解析身份和成员关系，再给业务查询注入工作区。关键记录引用由包含 `workspaceId` 的复合外键约束。双工作区验收验证列表、按 ID 读取和角色权限。 | [工作区中间件](../src/server/middleware/workspace.ts)、[租户验收脚本](../scripts/verify-tenancy.mjs)、[关联迁移](../src/server/db/migrations/003_workspace_relationships.sql) |
| 仪表盘指标怎么计算？ | 赢单率使用已关闭商机为分母，阶段分布是实时存量，平均停留和关闭时长使用不同的时间字段。 | [业务流程与指标](04-business-flows.md)、[仪表盘服务](../src/server/services/dashboard.service.ts) |

演示和本地验收使用开发身份。Cloudflare workerd 与 Hyperdrive 已在本地连接临时 PostgreSQL，验证健康探针、仪表盘及入站邮件归属。真实 Supabase 登录、Resend 投递和公网部署需另行验证。
