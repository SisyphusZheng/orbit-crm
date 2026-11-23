'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Hexagon, Loader2 } from 'lucide-react';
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
  CardTitle,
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
      router.push('/dashboard');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : '登录失败，请重试');
    },
  });

  // 演示环境（未接入认证服务）：直接进入系统，不暴露技术细节
  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
        <Card className="w-full max-w-sm">
          <CardHeader className="items-center text-center">
            <div className="mx-auto flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Hexagon className="size-5" />
            </div>
            <CardTitle className="mt-2">Orbit CRM</CardTitle>
            <CardDescription>
              当前为演示环境，无需登录即可体验。数据仅供演示，请勿录入真实客户信息。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button className="w-full" onClick={() => router.push('/dashboard')}>
              进入系统
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mx-auto flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Hexagon className="size-5" />
          </div>
          <CardTitle className="mt-2">登录 Orbit CRM</CardTitle>
          <CardDescription>使用邮箱与密码登录你的工作区</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => loginMutation.mutate({ mode: 'signin', values }))}
          >
            <div className="space-y-2">
              <Label htmlFor="email">邮箱</Label>
              <Input id="email" type="email" placeholder="you@example.com" {...form.register('email')} />
              {form.formState.errors.email && (
                <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">密码</Label>
              <Input id="password" type="password" placeholder="••••••••" {...form.register('password')} />
              {form.formState.errors.password && (
                <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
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
    </div>
  );
}
