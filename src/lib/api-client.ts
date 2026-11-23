import { isSupabaseConfigured } from './supabase';

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

/** 从一条 zod issue 里取可读文案（服务端 zValidator 直接返回 SafeParseError：{ error: { name, message, issues } }） */
function firstIssueMessage(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const issues = (value as { issues?: unknown }).issues;
  if (!Array.isArray(issues)) return null;
  for (const issue of issues) {
    if (!issue || typeof issue !== 'object') continue;
    const { message, path } = issue as { message?: unknown; path?: unknown };
    if (typeof message !== 'string' || message.length === 0) continue;
    const field = Array.isArray(path)
      ? path.filter((part) => typeof part === 'string' || typeof part === 'number').join('.')
      : '';
    return field ? `${field}: ${message}` : message;
  }
  return null;
}

/**
 * 统一解析服务端错误体，兼容三类格式：
 * - { error: '中文消息' }（AppError / onError）
 * - { error: { name, message, issues } }（@hono/zod-validator 默认输出格式）
 * - { success: false, error: {...} }（同上，外层包裹）
 */
export function extractApiErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object') {
    const body = payload as { error?: unknown; message?: unknown };
    if (typeof body.error === 'string' && body.error.length > 0) return body.error;
    if (body.error && typeof body.error === 'object') {
      const issue = firstIssueMessage(body.error);
      if (issue) return issue;
      const message = (body.error as { message?: unknown }).message;
      if (typeof message === 'string' && message.length > 0) return message;
    }
    if (typeof body.message === 'string' && body.message.length > 0) return body.message;
    const issue = firstIssueMessage(body);
    if (issue) return issue;
  }
  return `请求失败（${status}）`;
}

type SupabaseModule = typeof import('./supabase');

let supabaseModule: Promise<SupabaseModule> | null = null;
function loadSupabase(): Promise<SupabaseModule> {
  // 动态 import：@supabase/ssr SDK 不进入任何路由的首载 chunk
  supabaseModule ??= import('./supabase');
  return supabaseModule;
}

async function getAccessToken(): Promise<string | null> {
  try {
    const mod = await loadSupabase();
    return await mod.getSupabaseAccessToken();
  } catch {
    return null;
  }
}

/** 会话失效事件：由应用壳（AppShell）监听后走 next/navigation 跳登录，避免在数据层直接操作 window.location */
export const AUTH_UNAUTHORIZED_EVENT = 'orbit:unauthorized';

/** 401 全局兜底：清本地会话（Supabase 形态）并广播事件，避免会话过期后整站报错但用户无感知 */
async function handleUnauthorized(): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    const mod = await loadSupabase();
    await mod.signOutSupabase();
  } catch {
    // 清理失败不阻塞跳转
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
  }
}

/**
 * 统一 API 客户端：
 * - 自动附带 Supabase access token（已配置认证时，SDK 按需加载）；
 * - 统一错误解析为 ApiError（兼容 { error } 与 zValidator 的 ZodError 结构）；
 * - 401 统一清会话并跳登录。
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = await getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch (error) {
    throw new ApiError(0, '网络请求失败，请检查网络后重试', error);
  }

  if (!res.ok) {
    const payload: unknown = await res.json().catch(() => null);
    const message = extractApiErrorMessage(payload, res.status);
    if (res.status === 401) await handleUnauthorized();
    throw new ApiError(res.status, message, payload);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(res.status, '服务端响应不是合法 JSON', text);
  }
}

/** 查询参数序列化：跳过空值 */
export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') sp.set(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const jsonBody = (data: unknown): RequestInit => ({ body: JSON.stringify(data) });
