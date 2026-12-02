-- 邀请链接以摘要存储，收件人用同邮箱登录后才能加入。
CREATE TABLE public.workspace_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL REFERENCES public.workspaces (id) ON DELETE CASCADE,
    email text NOT NULL,
    "tokenHash" text NOT NULL UNIQUE,
    "invitedById" uuid NOT NULL,
    "acceptedById" uuid,
    "acceptedAt" timestamptz,
    "expiresAt" timestamptz NOT NULL,
    "createdAt" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "CHK_workspace_invitations_acceptance" CHECK (("acceptedById" IS NULL) = ("acceptedAt" IS NULL))
);
CREATE INDEX "IDX_workspace_invitations_workspace" ON public.workspace_invitations ("workspaceId");
