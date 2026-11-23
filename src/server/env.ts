/**
 * 运行时环境读取。
 *
 * 注意：`NODE_ENV` 在 OpenNext 构建产物里会被 define 成常量 `"production"`，而且
 * @opennextjs/aws 会在模块初始化时执行 `process.env.NODE_ENV = "production"`，
 * 所以 **不能** 用 `NODE_ENV !== 'production'` 判断「是否生产」：
 * - 本地 `next dev`：运行时 NODE_ENV=development；
 * - 本地 `wrangler` preview：NODE_ENV 被覆盖成 production，必须显式 `APP_ENV=development`；
 * - 已部署 Worker：两者都没有/为 production，按生产处理（fail-closed）。
 */
export function runtimeEnv(key: string): string | undefined {
  return process.env[key];
}

export function isLocalDevelopment(): boolean {
  const appEnv = runtimeEnv('APP_ENV');
  if (appEnv) return appEnv === 'development';
  return runtimeEnv('NODE_ENV') === 'development';
}

export function isProductionRuntime(): boolean {
  return !isLocalDevelopment();
}
