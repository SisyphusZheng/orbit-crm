import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// 当前未启用增量缓存（cacheComponents 已关闭，页面以客户端取数为主）；
// 后续如需 ISR/缓存再挂 R2 binding。
export default defineCloudflareConfig({});
