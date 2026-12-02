# 业务流程全景与全链路集成

本地候选支持线索、商机、合同、交付和客户经营的主链。功能的外部服务验收状态见[项目主页](../README.md#本地候选与升级)；本地完整示例见[客户旅程演示](06-starter-extension.md#本地客户旅程演示数据)。

## 一、产品边界

工作区成员关系和角色约束业务查询，界面支持创建、切换、邀请链接和离职交接。关键关联由同工作区复合外键保护。真实 Supabase 登录、飞书测试组织、真实模型和 RLS 尚未完成外部验收。

## 二、主链覆盖

| 环节 | 本地能力 | 入口或实现 |
| --- | --- | --- |
| 线索 | 来源去重、认领、培育/淘汰、移交和幂等转化 | `src/server/services/lead.service.ts`、线索页面 |
| 商机 | 管道、角色、原话出处、下一决策与试点结论；失败回滚 | `src/server/services/opportunity.service.ts`、商机页面 |
| 合同与交付 | 草稿、商业条款批准与签署；交接退回和接单、上线与客户验收 | `src/server/services/contract.service.ts`、客户履约页面 |
| 客户经营 | 价值回访、来源信号与跟进、续约、不续约和独立扩容 | 客户履约与客户经营页面 |
| 协作与集成 | 工作区邀请和成员移交；纪要模拟、人工整理及可选本地模型接口 | 工作区菜单、纪要建议页面；外部联调另验 |

## 三、复盘指标定义（与代码一致）

`GET /api/dashboard` 返回 `winRate / stageDistribution / avgStageDays / avgClosedDays / lostReasons` 五个复盘字段，前端在仪表盘渲染。所有指标都**按当前 workspace 聚合**（多租户隔离已实现），但仍是全量快照：不分负责人、不带时间窗口；时间范围/负责人维度列为规划。

| 指标 | 定义 / 公式 | 数据来源与实现 | 展示位置 |
| --- | --- | --- | --- |
| 赢单率 `winRate` | `Won 商机数 / (Won 商机数 + Lost 商机数)`；只统计已进入终态阶段的商机；无终态商机时后端返回 0，UI 显示 0% 并保留口径说明。**契约返回值是 0–1 小数**，前端按 `×100 取整` 展示百分比。 | `dashboard.service.ts`：`opportunities JOIN pipeline_stages`，`COUNT(*) FILTER (WHERE s."isWon")` / `(WHERE s."isLost")` | 「赢单率与阶段效率」卡片 + 进度条 |
| 阶段分布 `stageDistribution` | 按 `pipeline_stages.position` 升序，**仅非终态阶段**（`isWon=false AND isLost=false`）；每项 `{stageId,name,count}`，`count` = 当前处于该阶段的商机数。这是**存量分布口径**（原字段名 `funnel` 已改名，避免被误读成转化率）；不是跨阶段累计、也不含 Won/Lost；“曾到达某阶段/累计转化率”需要用 `activities` 的 `stage_changed` 轨迹重算，列为规划。 | `dashboard.service.ts`：`stageDistribution` = `pipelineRows.filter(!isWon && !isLost).map({stageId,name,count})` | `charts.tsx` 阶段分布卡片（文案明确“存量分布，不是转化率”） |
| 平均阶段停留 `avgStageDays` | 进行中商机**在当前阶段**的平均停留天数 = `AVG(now() - COALESCE(stageEnteredAt, createdAt))`，单位天、保留 1 位小数；Won/Lost 不计入；`stageEnteredAt` 缺失时回退 `createdAt`。 | `dashboard.service.ts`：`AVG(EXTRACT(EPOCH FROM (now() - COALESCE(...))) / 86400)` | 「赢单率与阶段效率」卡片 |
| 平均关闭周期 `avgClosedDays` | 已成交/已输单商机的生命周期 = `AVG(closedAt - createdAt)`，单位天、保留 1 位小数；无终态商机时返回 0，UI 显示「—」。用于回答「一单平均打多久」。 | `dashboard.service.ts`：`AVG(EXTRACT(EPOCH FROM ("closedAt" - "createdAt")) / 86400)`（Won/Lost） | 仪表盘 KPI 卡「平均关闭周期」 |
| 输单原因分布 `lostReasons` | 按 `lostReason` 分组计数，仅统计有值（Lost 终态）的商机，按数量倒序；枚举 `price / competitor / no_budget / no_decision / other`，前端映射中文（价格因素/竞品胜出/预算不足/决策未通过/其他）。 | `dashboard.service.ts` 分组查询；`src/server/domain/lost-reasons.ts`（枚举）、`src/lib/lost-reasons.ts`（中文标签） | 「输单原因分布」卡片 |

口径边界：① `stageDistribution` 是“当前阶段的存量分布”，不要说成“历史累计转化漏斗”；② 指标已按 workspace 过滤，但仍无负责人/时间维度，列为规划；③ 赢单率样本很小时（演示数据 2 胜 2 负）只适合说明算法，不适合当经营结论。

## 四、全链路邮件（已实现，含已知限制）

```
出站：记录抽屉填写 → POST /api/emails → Resend API → emails 表 + activities(email_sent)
                                        └ POST /api/webhooks/resend（svix 验签）→ 回写 delivered / bounced
入站：客户回信 → Cloudflare Email Worker → POST /api/webhooks/inbound（X-INBOUND-SECRET 共享密钥）
                                        → 按 SMTP 收件地址定位工作区 → 匹配联系人并记录时间线
```

- **已实现**：出站未配置 `RESEND_API_KEY` 时为开发模拟（只落库不外发，`providerMessageId` 带 `demo-`/`dev-` 前缀）；状态生命周期 `sent → delivered / bounced`（Resend 回调，svix 签名 + 5 分钟时间戳容差）；入站共享密钥校验、按发件人邮箱反查联系人并挂时间线；发送失败也落库（status=failed）便于排障。
- **代码路径**：`src/server/api/routes/emails.ts`、`src/server/api/routes/webhooks.ts`、`src/server/services/email.service.ts`、`src/components/records/record-emails.tsx`、`src/server/services/activity.service.ts`。
- **工作区归属**。用 `INBOUND_WORKSPACE_ROUTES` 将 SMTP 信封收件地址绑定到工作区 UUID。应用只在该工作区内按发件人匹配联系人，未唯一命中时在同一工作区保存为独立邮件。未知收件地址返回 404，缺少映射配置或目标工作区不可用时返回 503。带有 Message-ID 的重复投递按工作区去重。
- **已知限制（不隐藏）**：收件人/主题/正文手填，不自动带出联系人邮箱；无模板、无回复、无线程合并；公司记录不聚合其联系人的邮件；入站未命中不提供手动关联。以上均为规划。
- **演示注意**：本地 `.env.local` 未配置 Resend（key 为空）时邮件是**模拟发送**，演示时按“开发模拟、只落库不外发”说明，不要声称真实外发。

集成配置：

| 环境变量 | 用途 | 缺省行为 |
| --- | --- | --- |
| `RESEND_API_KEY` | Resend 出站 | 模拟发送（仅落库） |
| `RESEND_FROM` | 发件人地址（需在 Resend 验证域名） | `onboarding@resend.dev` |
| `RESEND_WEBHOOK_SECRET` | Resend 状态回调 svix 验签 | dev 放行 / 生产拒绝 |
| `INBOUND_SECRET` | 入站邮件转发共享密钥 | dev 放行 / 生产拒绝 |
| `INBOUND_WORKSPACE_ROUTES` | 小写收件地址到工作区 UUID 的 JSON 对象 | 拒绝入站请求 |

Cloudflare Email Worker（部署在 CF 侧，与本项目同账号）：

```js
export default {
  async email(message, env) {
    const raw = await new Response(message.raw).text();
    const response = await fetch("https://<你的域名>/api/webhooks/inbound", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-INBOUND-SECRET": env.INBOUND_SECRET },
      body: JSON.stringify({
        from: message.from,
        to: message.to, // SMTP 信封收件地址
        subject: message.headers.get("subject") ?? "",
        body: raw.slice(0, 50000), // P1: 用 postal-mime 解析正文
        messageId: message.headers.get("message-id"),
      }),
    });
    if (response.status === 404) {
      message.setReject("Recipient not configured");
    } else if (!response.ok) {
      throw new Error(`CRM inbound email returned ${response.status}`);
    }
  },
};
```

## 五、演示与验证

在专用库按[客户旅程准备步骤](06-starter-extension.md#本地客户旅程演示数据)运行 `pnpm demo:journey --reset`；命令会重置两个演示工作区。`pnpm verify:tenancy --strict`、`pnpm verify:journey` 及各领域脚本在本地验证隔离和业务行为，示例数据不代表实际客户。开发环境未配置 Resend 时邮件为落库模拟；真实投递和外部账号须单独验收。
