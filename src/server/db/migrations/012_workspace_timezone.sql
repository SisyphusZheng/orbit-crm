ALTER TABLE public.workspaces ADD COLUMN "timeZone" text NOT NULL DEFAULT 'Asia/Shanghai';

-- 存量 dueAt 保留绝对时间，新提交的日期型截止日独立存储，时区切换后也保留用户选中的日期。
ALTER TABLE public.tasks
    ADD COLUMN "dueOn" date,
    ADD CONSTRAINT "CHK_tasks_due_kind" CHECK (num_nonnulls("dueAt", "dueOn") <= 1);
