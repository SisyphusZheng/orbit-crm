-- 保留离开成员作为历史记录的归属，同时把登录后的工作区访问限制在有效成员。
ALTER TABLE public.memberships ADD COLUMN "disabledAt" timestamptz;
