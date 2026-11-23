# 截图说明

本目录截图中的公司、联系人、商机、邮件均为**虚构演示数据**（Acme / Stark / Wayne 等为常见虚构名称），不含任何真实客户或个人信息。

截图可能滞后于 UI 迭代，以实际运行效果为准。生成演示数据与本地运行：

```bash
pnpm install
cp .env.example .env.local      # 配置 DATABASE_URL
pnpm db:reset                   # 重灌演示数据（8 公司 / 12 联系人 / 13 商机，跨 6 个月）
pnpm dev                        # http://localhost:3000
```
