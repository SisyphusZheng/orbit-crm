'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mail, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, buildQuery } from '@/lib/api-client';
import { formatRelative } from '@/lib/format';
import { invalidateRecord, queryKeys } from '@/lib/query-keys';
import type { Email, TargetType } from '@/lib/types';
import { RecordSection } from './record-section';

export function RecordEmails({
  targetType,
  targetId,
  /** person 详情带邮箱时由抽屉传入，撰写区自动带入收件人 */
  defaultTo,
}: {
  targetType: TargetType;
  targetId: string;
  defaultTo?: string | null;
}) {
  const queryClient = useQueryClient();
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  // 用户手动改过收件人后不再自动带入，避免覆盖输入
  const mailToTouched = useRef(false);

  useEffect(() => {
    if (defaultTo && !mailToTouched.current) setMailTo(defaultTo);
  }, [defaultTo]);

  const emailsQuery = useQuery({
    queryKey: queryKeys.record.emails(targetType, targetId),
    queryFn: () => api<Email[]>(`/emails${buildQuery({ targetType, targetId })}`),
  });

  const sendEmailMutation = useMutation({
    mutationFn: () =>
      api<Email>('/emails', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          to: mailTo.trim(),
          subject: mailSubject.trim(),
          body: mailBody,
        }),
      }),
    onSuccess: () => {
      setMailTo('');
      setMailSubject('');
      setMailBody('');
      invalidateRecord(queryClient, targetType, targetId);
      toast.success('邮件已发送');
    },
    onError: (error) => toast.error(error.message),
  });

  const canSend =
    Boolean(mailTo.trim()) && Boolean(mailSubject.trim()) && Boolean(mailBody.trim());

  return (
    <RecordSection title="邮件" count={emailsQuery.data?.length}>
      <div className="space-y-2">
        {emailsQuery.data?.map((email) => (
          <div key={email.id} className="rounded-lg border p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                  // 方向徽章去彩：自己发的=描边（弱），收到的=实底（强），只靠层级区分，
                  // 不再用 blue/emerald 两个与业务语义无关的高饱和色。
                  email.direction === 'out'
                    ? 'text-muted-foreground ring-1 ring-border ring-inset'
                    : 'bg-muted text-foreground'
                }`}
              >
                {email.direction === 'out' ? '发出' : '收到'}
              </span>
              <span className="text-xs text-muted-foreground-weak">
                {email.status} · {formatRelative(email.createdAt)}
              </span>
            </div>
            <p className="mt-1 truncate text-sm font-medium">{email.subject}</p>
            <p className="text-xs text-muted-foreground">
              {email.direction === 'out' ? `→ ${email.toAddr}` : `← ${email.fromAddr}`}
            </p>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">
              {email.body}
            </p>
          </div>
        ))}
        {emailsQuery.data?.length === 0 && (
          <EmptyState
            size="compact"
            icon={Mail}
            title="暂无邮件往来"
            hint="从下方撰写第一封邮件，或等待收件同步。"
            className="rounded-lg border border-dashed border-border/70"
          />
        )}
        {emailsQuery.isError && (
          <p className="text-xs text-destructive">邮件加载失败：{emailsQuery.error.message}</p>
        )}
      </div>
      <div className="mt-2 space-y-2 rounded-lg border p-2.5">
        <Input
          value={mailTo}
          onChange={(event) => {
            mailToTouched.current = true;
            setMailTo(event.target.value);
          }}
          placeholder="收件人邮箱…"
          aria-label="收件人邮箱"
        />
        <Input
          value={mailSubject}
          onChange={(event) => setMailSubject(event.target.value)}
          placeholder="主题…"
          aria-label="邮件主题"
        />
        <Textarea
          value={mailBody}
          onChange={(event) => setMailBody(event.target.value)}
          placeholder="正文…"
          rows={3}
          aria-label="邮件正文"
        />
        <Button
          size="sm"
          disabled={!canSend || sendEmailMutation.isPending}
          onClick={() => sendEmailMutation.mutate()}
        >
          {sendEmailMutation.isPending && <Loader2 className="size-3 animate-spin" />}
          <Send className="size-3" />
          发送邮件
        </Button>
        <p className="text-xs text-muted-foreground-weak">未配置邮件服务时为模拟发送（仅落库，不真实外发）</p>
      </div>
    </RecordSection>
  );
}
