--
-- 002_workspaces.sql —— 最小多租户
--
-- 目标：
--   1. 新增 workspaces / memberships 两张表；
--   2. 9 张业务表加 "workspaceId" uuid（先可空 → 回填默认工作区 → 置 NOT NULL + 索引）；
--   3. 默认工作区 slug='default'，开发用户（全 0 UUID）为 owner；
--   4. 全部存量数据回填到默认工作区。
--
-- 约定：
--   - 默认工作区 id 与后端常量 src/server/domain/workspace-constants.ts 保持一致；
--   - 本文件首先进入 001_init.sql 建出来的空库执行，也用于已有数据的开发库；
--     ADD COLUMN IF NOT EXISTS / ON CONFLICT DO NOTHING / UPDATE ... WHERE IS NULL 均可重复执行；
--   - 本文件由 scripts/db-migrate.mjs 包在单个事务里执行，失败整体回滚。
--

--
-- 1. workspaces / memberships
--
CREATE TABLE IF NOT EXISTS public.workspaces (
    id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT "PK_workspaces" PRIMARY KEY (id),
    CONSTRAINT "UQ_workspaces_slug" UNIQUE (slug)
);

CREATE TABLE IF NOT EXISTS public.memberships (
    id uuid NOT NULL,
    "workspaceId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    role text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT "PK_memberships" PRIMARY KEY (id),
    CONSTRAINT "UQ_memberships_user_workspace" UNIQUE ("userId", "workspaceId"),
    CONSTRAINT "CHK_memberships_role" CHECK (role IN ('owner', 'admin', 'member'))
);

CREATE INDEX IF NOT EXISTS "IDX_memberships_workspaceId" ON public.memberships USING btree ("workspaceId");
CREATE INDEX IF NOT EXISTS "IDX_memberships_userId" ON public.memberships USING btree ("userId");

--
-- 2. 默认工作区 + 开发用户 owner membership（幂等）
--
INSERT INTO public.workspaces (id, name, slug, "createdAt")
VALUES ('00000000-0000-4000-8000-0000000000aa', '默认工作区', 'default', now())
ON CONFLICT DO NOTHING;

INSERT INTO public.memberships (id, "workspaceId", "userId", role, "createdAt")
SELECT '00000000-0000-4000-8000-0000000000bb', w.id, '00000000-0000-0000-0000-000000000000', 'owner', now()
  FROM public.workspaces w
 WHERE w.slug = 'default'
ON CONFLICT ("userId", "workspaceId") DO NOTHING;

--
-- 3. 9 张业务表加 "workspaceId"（可空 → 回填 → NOT NULL + 索引）
--    回填目标统一取 slug='default' 的工作区；若默认工作区缺失，SET NOT NULL 会失败并整体回滚。
--
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.companies SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.companies ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_companies_workspaceId" ON public.companies USING btree ("workspaceId");

ALTER TABLE public.people ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.people SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.people ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_people_workspaceId" ON public.people USING btree ("workspaceId");

ALTER TABLE public.opportunities ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.opportunities SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.opportunities ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_opportunities_workspaceId" ON public.opportunities USING btree ("workspaceId");

ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.notes SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.notes ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_notes_workspaceId" ON public.notes USING btree ("workspaceId");

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.tasks SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.tasks ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_tasks_workspaceId" ON public.tasks USING btree ("workspaceId");

ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.activities SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.activities ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_activities_workspaceId" ON public.activities USING btree ("workspaceId");

ALTER TABLE public.favorites ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.favorites SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.favorites ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_favorites_workspaceId" ON public.favorites USING btree ("workspaceId");

ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.emails SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.emails ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_emails_workspaceId" ON public.emails USING btree ("workspaceId");

ALTER TABLE public.pipeline_stages ADD COLUMN IF NOT EXISTS "workspaceId" uuid;
UPDATE public.pipeline_stages SET "workspaceId" = (SELECT id FROM public.workspaces WHERE slug = 'default') WHERE "workspaceId" IS NULL;
ALTER TABLE public.pipeline_stages ALTER COLUMN "workspaceId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "IDX_pipeline_stages_workspaceId" ON public.pipeline_stages USING btree ("workspaceId");
