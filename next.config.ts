import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // CRM 是全动态的数据应用（实时列表/看板/统计），静态化收益低，
  // 关闭 cacheComponents 以解除路由段动态约束（决策记录见 docs/02-architecture.md）
  cacheComponents: false,
  // Cloudflare Workers 部署（OpenNext）：图片不走 Vercel 优化管道
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
