# Orbit CRM

[在线体验](https://orbit-crm.freemanzheng.workers.dev/login) · [免登录观看 73 秒实录](https://raw.githubusercontent.com/SisyphusZheng/orbit-crm/main/docs/demo/orbit-customer-journey.mp4) · [界面图集](docs/screenshots/README.md) · [本地启动](#本地启动) · [二次开发](docs/06-starter-extension.md)

Orbit 是一套面向 B2B 团队的多租户 CRM，也可以作为 TypeScript 全栈项目的起点。销售把客户原话转成商机，实施人员从合同接手交付，客户成功团队沿着同一份记录追踪验收、回访和续约。

![星屿精工的客户履约页面，左侧是交接范围和责任人，右侧是续约、扩容与已生效年费](docs/screenshots/12-live-delivery.png)

## 在线体验

使用维护者单独提供的演示账号[登录工作区](https://orbit-crm.freemanzheng.workers.dev/login)，再打开下面的场景。演示区由多人共享，修改会保留，请只填写虚构信息。没有账号也能[浏览截图](docs/screenshots/README.md)或[查看本地演示录像](docs/demo/orbit-customer-journey.mp4)。

| 想体验什么 | 打开后怎么操作 |
| --- | --- |
| [从一条线索开始](https://orbit-crm.freemanzheng.workers.dev/leads?workspace=ab52125a-cb1f-401b-aa6b-3cd15783a879&record=344f81c6-4a0f-46a6-af3a-d7e531f1de1e) | 阅读云栈材料的客户原话，认领后转化为商机。若已有其他访客操作，可在「线索」里登记自己的练习记录。 |
| [查看合同如何交付](https://orbit-crm.freemanzheng.workers.dev/contracts/646e4260-aedd-422e-94ab-ac3e823fdfae/lifecycle?workspace=ab52125a-cb1f-401b-aa6b-3cd15783a879) | 在星屿精工首年合同中核对承诺范围、排除项和负责人，再查看实际上线、客户验收与回访依据。 |
| [核对续约和扩容金额](https://orbit-crm.freemanzheng.workers.dev/companies/257088a5-f1fb-4795-a824-19c99f3b6b19/commercial) | 把统计日从 2026-11-02 改到 2026-11-03。原年费 12 万元续签为 10 万元，另一个工厂新增 4 万元。合同生效后合计 14 万元，原单缩减的 2 万元仍单独可查。 |

想自己走完全程，可以将首期合同到期日设在未来 30 天内。登记签署后，在「客户履约」里把实施负责人选为自己，完成接单、上线、验收和回访，再到「续约与扩容」创建续约商机。

## 功能与实现

| 场景 | 关键行为 | 代码入口 |
| --- | --- | --- |
| 线索转化 | 认领、培育与移交保留来源。同一线索重复转化返回已有商机。 | [线索服务](src/server/services/lead.service.ts) |
| 销售管道 | 看板拖拽后立即显示新阶段，保存失败时回滚。阶段变化和活动记录一起提交。 | [商机看板](src/app/(app)/deals/page.tsx) · [商机服务](src/server/services/opportunity.service.ts) |
| 合同审批 | 条款变更后重新审批。旧版本提交返回 409，签署时保存凭据。 | [合同服务](src/server/services/contract.service.ts) |
| 交付与客户经营 | 交接可以退回，实际上线和客户验收分别记录。复查使用信号时区分指标下降和数据过期。 | [实施交接](src/server/services/delivery.service.ts) · [经营与复查](src/server/services/lifecycle-operations.service.ts) |
| 工作区隔离 | 服务端校验有效成员关系与角色，关键业务关联受同工作区复合外键约束。演示账号仅能进入指定工作区。 | [工作区授权](src/server/middleware/workspace.ts) · [关联约束](src/server/db/migrations/003_workspace_relationships.sql) |

![商机看板按销售阶段排列，显示各阶段金额与客户卡片](docs/screenshots/03-deals-kanban.png)

前端使用 Next.js 16、React 19、Tailwind CSS 4 和 shadcn/ui。TanStack Query 管理请求缓存，TanStack Table 和 dnd-kit 支持表格与看板。Hono 接收 API 请求，Zod 校验输入，TypeORM 通过 PostgreSQL 事务写入业务数据。

公网实例使用 Cloudflare Workers、Hyperdrive、Supabase Auth 和 PostgreSQL。本地可直接启动应用和数据库。AI 纪要支持人工确认和可选本地模型，飞书卡片目前以模拟事件验证。演示账号不能外发邮件、调用外部模型或邀请成员。

## 本地启动

准备 Git、Node.js 24、pnpm 12.3.4 和 Docker。下面的示例使用独立的 PostgreSQL 17 容器和本机端口 55432。已有的环境变量优先于配置文件，请确保 `DATABASE_URL` 指向专用演示库。

```bash
git clone https://github.com/SisyphusZheng/orbit-crm.git
cd orbit-crm
pnpm install --frozen-lockfile
cp .env.example .env.local

docker run --name orbit-demo-pg -d \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=orbit_demo_local \
  -p 127.0.0.1:55432:5432 postgres:17

until docker exec orbit-demo-pg pg_isready -U postgres -d orbit_demo_local; do sleep 1; done
pnpm db:migrate
ORBIT_DEMO_DATABASE_NAME=orbit_demo_local pnpm db:seed
pnpm dev
```

打开 [localhost:3000](http://localhost:3000)，进入本地演示工作区。基础数据包括 8 家公司、12 位联系人和 13 条商机。也可以从左上角新建空白工作区，录入自己的第一条客户记录。

要复现录像中的交付与续约案例，请按[本地客户旅程说明](docs/06-starter-extension.md#本地客户旅程演示数据)操作。该脚本会重置指定演示区的数据。

## 二次开发与验证

[二开指南](docs/06-starter-extension.md)以合同台账为例，说明如何复用表格、关联选择器、表单和抽屉，并通过「归档编号」练习一次从数据库迁移到浏览器读写的字段扩展。

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

浏览器与数据库回归需要独立测试库。可在 [CI 工作流](.github/workflows/ci.yml) 中查看迁移复跑、租户隔离、并发写入和客户旅程验收的执行顺序。

| 进一步阅读 | 内容 |
| --- | --- |
| [系统架构](docs/02-architecture.md) | 请求链路、权限边界、事务和运行时差异 |
| [业务流程](docs/04-business-flows.md) | 客户关系、销售阶段和业务规则 |
| [部署手册](docs/03-deployment.md) | 数据库准备、身份认证、Workers 发布与健康检查 |
| [工程案例](docs/05-portfolio.md) | 分页与筛选、拖拽回滚、工作区隔离的复现和取舍 |

## 许可

项目采用 [MIT 许可证](LICENSE)。交互设计参考了 [Twenty CRM](https://github.com/twentyhq/twenty)。
