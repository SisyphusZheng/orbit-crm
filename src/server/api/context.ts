import type { DataSource } from 'typeorm';
import type { WorkspaceRole } from '../domain/workspace-constants';
import type { Profile } from '../entities/profile';
import type { Workspace } from '../entities/workspace';

/** 所有路由共享的 Hono 上下文类型：每请求数据源 + 认证中间件注入的当前用户 */
export type ApiEnv = {
  Variables: {
    db: DataSource;
    profile: Profile;
    /** 由服务端认证身份派生的演示工作区限制。 */
    demoWorkspaceId: string | null;
    /** 请求级追踪 ID（响应头 X-Request-Id + 结构化日志），见 middleware/security.ts */
    requestId: string;
    /** 工作区上下文（workspaceMiddleware 注入）：所有业务查询/写入按它隔离 */
    workspace: Workspace;
    /** 当前用户在当前工作区的角色（owner|admin|member） */
    workspaceRole: WorkspaceRole;
  };
};
