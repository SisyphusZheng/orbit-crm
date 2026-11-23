import { handle } from 'hono/vercel';
import { app } from '@/server/api/app';

// API 全部动态：认证/数据库等运行时 env 必须在请求期读取，
// 同时避免 Next 在构建期把 GET 路由静态化（构建期读不到 Worker 运行时 secret）。
export const dynamic = 'force-dynamic';

export const GET = handle(app);
export const POST = handle(app);
export const PATCH = handle(app);
export const PUT = handle(app);
export const DELETE = handle(app);
