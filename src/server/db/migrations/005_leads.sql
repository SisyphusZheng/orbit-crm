-- 转化事务保存来源与责任人；商机负责人与线索负责人均引用有效工作区成员。
ALTER TABLE public.opportunities
    ADD COLUMN "ownerId" uuid,
    ADD CONSTRAINT "UQ_opportunities_workspace_id" UNIQUE ("workspaceId", id),
    ADD CONSTRAINT "FK_opportunities_workspace_owner" FOREIGN KEY ("ownerId", "workspaceId")
        REFERENCES public.memberships ("userId", "workspaceId");

CREATE INDEX "IDX_opportunities_workspace_owner" ON public.opportunities ("ownerId", "workspaceId");

CREATE TABLE public.leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    title text NOT NULL,
    channel text NOT NULL,
    "sourceReference" text NOT NULL,
    "sourceExcerpt" text NOT NULL,
    "companyName" text,
    "contactName" text,
    "createdById" uuid,
    "ownerId" uuid,
    "assignedById" uuid,
    "assignedAt" timestamptz,
    "opportunityId" uuid,
    "convertedAt" timestamptz,
    "createdAt" timestamp without time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp without time zone NOT NULL DEFAULT now(),
    CONSTRAINT "UQ_leads_workspace_source" UNIQUE ("workspaceId", channel, "sourceReference"),
    CONSTRAINT "UQ_leads_opportunity" UNIQUE ("opportunityId"),
    CONSTRAINT "FK_leads_workspace" FOREIGN KEY ("workspaceId")
        REFERENCES public.workspaces (id) ON DELETE CASCADE,
    CONSTRAINT "FK_leads_workspace_owner" FOREIGN KEY ("ownerId", "workspaceId")
        REFERENCES public.memberships ("userId", "workspaceId"),
    CONSTRAINT "FK_leads_created_by" FOREIGN KEY ("createdById")
        REFERENCES public.profiles (id) ON DELETE SET NULL,
    CONSTRAINT "FK_leads_assigned_by" FOREIGN KEY ("assignedById")
        REFERENCES public.profiles (id) ON DELETE SET NULL,
    CONSTRAINT "FK_leads_workspace_opportunity" FOREIGN KEY ("workspaceId", "opportunityId")
        REFERENCES public.opportunities ("workspaceId", id),
    CONSTRAINT "CHK_leads_conversion" CHECK (("opportunityId" IS NULL) = ("convertedAt" IS NULL))
);
CREATE INDEX "IDX_leads_workspace_created" ON public.leads ("workspaceId", "createdAt", id);
CREATE INDEX "IDX_leads_workspace_owner" ON public.leads ("ownerId", "workspaceId");
CREATE INDEX "IDX_leads_created_by" ON public.leads ("createdById");
CREATE INDEX "IDX_leads_assigned_by" ON public.leads ("assignedById");
