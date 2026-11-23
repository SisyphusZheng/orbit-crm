import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Vitest 配置（Node 环境）。
 *
 * 只跑纯逻辑层测试：zod schema、格式化、queryKey、API 错误解析、运行时环境判定。
 * 组件/页面与数据库集成测试需要 jsdom 与真实 PG，暂不在默认 test 中（见 docs/02 §6）。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    restoreMocks: true,
    clearMocks: true,
  },
});
