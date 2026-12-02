import type { SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * 认证双模式：
 * - 配置了 NEXT_PUBLIC_SUPABASE_* → 邮箱密码登录（真实认证）；
 * - 未配置 → 本地演示直通（服务端注入演示用户），无需登录。
 *
 * @supabase/ssr 采用动态 import：SDK 只在真正需要取 session / 登录 / 登出时下载，
 * 不再进入任何路由的首载 chunk（此前全站首载多付 ~48.9KB gzip）。
 */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let browserClientPromise: Promise<SupabaseClient> | null = null;

export async function getSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) return null;
  browserClientPromise ??= import('@supabase/ssr').then(({ createBrowserClient }) =>
    createBrowserClient(SUPABASE_URL!, SUPABASE_ANON_KEY!),
  );
  return browserClientPromise;
}

export async function getSupabaseRequestSession(): Promise<{ token: string; profileId: string } | null> {
  try {
    const supabase = await getSupabaseBrowserClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    return session ? { token: session.access_token, profileId: session.user.id } : null;
  } catch {
    return null;
  }
}

export async function signOutSupabase(): Promise<void> {
  try {
    const supabase = await getSupabaseBrowserClient();
    await supabase?.auth.signOut();
  } catch {
    // 登出失败不阻塞后续跳转
  }
}
