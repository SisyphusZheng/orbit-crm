import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 本仓构建/运行产物：OpenNext 输出、Wrangler 本地状态、覆盖率报告。
    // 它们不是源码，若被扫描会产生上千条假 error，把真正的代码问题淹没。
    ".open-next/**",
    ".wrangler/**",
    "coverage/**",
    // 上游设计工具附带的浏览器引擎独立发行。
    ".agents/skills/impeccable/scripts/**",
    // 本地工具缓存
    ".v2c/**",
  ]),
]);

export default eslintConfig;
