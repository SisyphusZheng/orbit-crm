CREATE TABLE public.procurement_roles (
    "workspaceId" uuid NOT NULL,
    "opportunityId" uuid NOT NULL,
    "personId" uuid NOT NULL,
    role text NOT NULL,
    PRIMARY KEY ("workspaceId", "opportunityId", "personId", role),
    CONSTRAINT "FK_procurement_roles_workspace_opportunity" FOREIGN KEY ("workspaceId", "opportunityId")
      REFERENCES public.opportunities ("workspaceId", id) ON DELETE CASCADE,
    CONSTRAINT "FK_procurement_roles_workspace_person" FOREIGN KEY ("workspaceId", "personId")
      REFERENCES public.people ("workspaceId", id) ON DELETE CASCADE,
    CONSTRAINT "CHK_procurement_roles_role" CHECK (role IN ('budget_owner', 'decision_maker', 'advisor', 'acceptance_owner', 'sponsor'))
);
CREATE INDEX "IDX_procurement_roles_workspace_person" ON public.procurement_roles ("workspaceId", "personId");

CREATE TABLE public.deal_discovery (
    "workspaceId" uuid NOT NULL,
    "opportunityId" uuid NOT NULL,
    requirement text,
    "sourceReference" text,
    "sourceExcerpt" text,
    "nextDecision" text,
    "nextDecisionOn" date,
    "pilotMode" text NOT NULL DEFAULT 'undecided',
    "pilotScope" text,
    "pilotCriteria" text,
    "pilotResult" text,
    "pilotReason" text,
    "pilotApprovedById" uuid,
    "updatedById" uuid NOT NULL,
    revision integer NOT NULL DEFAULT 1,
    "updatedAt" timestamp without time zone NOT NULL DEFAULT now(),
    PRIMARY KEY ("workspaceId", "opportunityId"),
    CONSTRAINT "FK_deal_discovery_workspace_opportunity" FOREIGN KEY ("workspaceId", "opportunityId")
      REFERENCES public.opportunities ("workspaceId", id) ON DELETE CASCADE,
    CONSTRAINT "CHK_deal_discovery_source" CHECK (
      (requirement IS NULL AND "sourceReference" IS NULL AND "sourceExcerpt" IS NULL)
      OR (requirement IS NOT NULL AND "sourceReference" IS NOT NULL AND "sourceExcerpt" IS NOT NULL)),
    CONSTRAINT "CHK_deal_discovery_pilot" CHECK (
      ("pilotMode" = 'undecided' AND "pilotReason" IS NULL AND "pilotApprovedById" IS NULL AND
        "pilotScope" IS NULL AND "pilotCriteria" IS NULL AND "pilotResult" IS NULL)
      OR ("pilotMode" = 'required' AND "pilotScope" IS NOT NULL AND "pilotCriteria" IS NOT NULL
        AND "pilotResult" IS NOT NULL AND "pilotResult" IN ('pending', 'passed', 'failed')
        AND "pilotReason" IS NULL AND "pilotApprovedById" IS NULL)
      OR ("pilotMode" IN ('waived', 'exception') AND "pilotReason" IS NOT NULL AND "pilotApprovedById" IS NOT NULL
        AND "pilotScope" IS NULL AND "pilotCriteria" IS NULL AND "pilotResult" IS NULL))
);
