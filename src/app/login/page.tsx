'use client';

import { ThemeToggle } from '@/components/common/theme-toggle';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Orbit, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';

const loginFormSchema = z.object({
  email: z.string().min(1, '请输入邮箱').email('邮箱格式不正确'),
  password: z.string().min(6, '密码至少 6 位'),
});
type LoginFormValues = z.infer<typeof loginFormSchema>;

/** 注册开关：默认关闭（演示环境只保留登录），设置 NEXT_PUBLIC_ALLOW_SIGNUP=true 才展示注册 */
const allowSignup = process.env.NEXT_PUBLIC_ALLOW_SIGNUP === 'true';

export default function LoginPage() {
  const router = useRouter();
  function continueToApp() {
    const url = new URL(window.location.href);
    if (url.searchParams.get('next') === '/join') {
      window.location.replace(`/join${url.hash}`);
      return;
    }
    router.push('/dashboard');
  }

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  const loginMutation = useMutation({
    mutationFn: async ({
      mode,
      values,
    }: {
      mode: 'signin' | 'signup';
      values: LoginFormValues;
    }) => {
      const supabase = await getSupabaseBrowserClient();
      if (!supabase) throw new Error('登录服务暂不可用，请稍后再试');
      const { error } =
        mode === 'signin'
          ? await supabase.auth.signInWithPassword(values)
          : await supabase.auth.signUp(values);
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      if (variables.mode === 'signup') {
        toast.success('注册成功，请查收确认邮件后登录');
        return;
      }
      continueToApp();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : '登录失败，请重试');
    },
  });

  // 演示环境（未接入认证服务）：直接进入演示工作区，不暴露技术细节
  if (!isSupabaseConfigured) {
    return (
      <main className="auth-page"><div className="absolute right-5 top-5"><ThemeToggle /></div>
        <Card className="auth-card w-full max-w-md">
          <CardHeader className="gap-3">
            <div className="mb-4 flex items-center text-primary">
              <Orbit className="size-12" />
            </div>
            <h1 className="text-3xl font-semibold">Orbit CRM</h1>
            <CardDescription>
              当前为演示环境，无需登录即可体验。数据仅供演示，请勿录入真实客户信息。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button className="w-full" onClick={continueToApp}>
              进入演示工作区
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="auth-page"><div className="absolute right-5 top-5"><ThemeToggle /></div>
      <Card className="auth-card w-full max-w-md">
        <CardHeader className="gap-3">
          <div className="mb-4 flex items-center text-primary">
            <Orbit className="size-12" />
          </div>
          <h1 className="text-3xl font-semibold">登录 Orbit CRM</h1>
          <CardDescription>使用邮箱与密码登录你的工作区</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => loginMutation.mutate({ mode: 'signin', values }))}
          >
            <div className="space-y-2">
              <Label htmlFor="email">邮箱</Label>
              <Input id="email" aria-invalid={Boolean(form.formState.errors.email)} aria-describedby={form.formState.errors.email ? "email-error" : undefined} autoComplete="username" type="email" placeholder="you@example.com" {...form.register('email')} />
              {form.formState.errors.email && (
                <p role="alert" id="email-error" className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">密码</Label>
              <Input id="password" aria-invalid={Boolean(form.formState.errors.password)} aria-describedby={form.formState.errors.password ? "password-error" : undefined} autoComplete="current-password" type="password" placeholder="••••••••" {...form.register('password')} />
              {form.formState.errors.password && (
                <p role="alert" id="password-error" className="text-xs text-destructive">{form.formState.errors.password.message}</p>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={loginMutation.isPending}>
                {loginMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                登录
              </Button>
              {allowSignup && (
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  disabled={loginMutation.isPending}
                  onClick={() =>
                    form.handleSubmit((values) => loginMutation.mutate({ mode: 'signup', values }))()
                  }
                >
                  注册
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
