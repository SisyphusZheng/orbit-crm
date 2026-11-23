import type {
  DataSource,
  EntityManager,
  EntityTarget,
  ObjectLiteral,
  Repository,
} from 'typeorm';

/**
 * 事务内外的统一执行器：DataSource（未开事务）或 EntityManager（事务内）。
 * Service 层只依赖这个联合类型，既能被路由直接调用，也能被 `withTransaction` 包进事务复用。
 */
export type DbExecutor = DataSource | EntityManager;

/**
 * 取仓储。DataSource 与 EntityManager 的 `getRepository` 重载在联合类型上无法直接调用，
 * 这里收敛成单一签名；运行时两者都实现了同名方法。
 */
export function repository<E extends ObjectLiteral>(
  executor: DbExecutor,
  target: EntityTarget<E>,
): Repository<E> {
  return (executor as EntityManager).getRepository(target);
}

/** 统一事务入口：业务写 + activity 审计 + 多态级联清理必须在同一事务内完成。 */
export function withTransaction<T>(
  executor: DbExecutor,
  work: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  return (executor as EntityManager).transaction(work);
}

/** 原生 SQL（只用于聚合查询）；DataSource 与 EntityManager 都实现了 query。 */
export function rawQuery<T>(
  executor: DbExecutor,
  sql: string,
  parameters: unknown[] = [],
): Promise<T> {
  return (executor as EntityManager).query(sql, parameters) as Promise<T>;
}
