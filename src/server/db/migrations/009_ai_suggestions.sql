-- Minutes are submitted explicitly against one authorized workspace/company/opportunity.
CREATE TABLE public.ai_suggestions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "opportunityId" uuid NOT NULL,
    "companyId" uuid NOT NULL,
    "sourceReference" text NOT NULL CHECK (btrim("sourceReference") <> ''),
    "occurredOn" date NOT NULL,
    "sourceText" text NOT NULL CHECK (btrim("sourceText") <> ''),
    "submittedBy" jsonb NOT NULL,
    "submittedAt" timestamptz NOT NULL DEFAULT now(),
    mode text NOT NULL CHECK (mode IN ('fixture', 'manual', 'local_model')),
    status text NOT NULL CHECK (status IN ('pending', 'clarification', 'approved', 'rejected')),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    "targetRevision" integer NOT NULL CHECK ("targetRevision" >= 0),
    "beforeValues" jsonb NOT NULL,
    changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'array'),
    clarification text,
    CONSTRAINT "FK_ai_suggestions_opportunity" FOREIGN KEY ("workspaceId", "opportunityId", "companyId")
        REFERENCES public.opportunities ("workspaceId", id, "companyId"),
    UNIQUE ("workspaceId", id),
    UNIQUE ("workspaceId", "opportunityId", "sourceReference")
);

CREATE INDEX "IDX_ai_suggestions_target" ON public.ai_suggestions ("workspaceId", "opportunityId", "submittedAt");

CREATE TABLE public.ai_suggestion_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "suggestionId" uuid NOT NULL,
    "eventId" text,
    channel text NOT NULL CHECK (channel IN ('web', 'feishu_simulation')),
    "actorId" uuid NOT NULL,
    actor jsonb NOT NULL,
    input jsonb NOT NULL,
    "priorState" jsonb NOT NULL,
    result jsonb NOT NULL,
    "createdAt" timestamptz NOT NULL DEFAULT now(),
    CHECK ((channel = 'web' AND "eventId" IS NULL) OR (channel = 'feishu_simulation' AND "eventId" IS NOT NULL)),
    CONSTRAINT "UQ_ai_suggestion_events_workspace_event" UNIQUE ("workspaceId", "eventId"),
    FOREIGN KEY ("workspaceId", "suggestionId") REFERENCES public.ai_suggestions ("workspaceId", id) ON DELETE CASCADE
);

CREATE INDEX "IDX_ai_suggestion_events_history" ON public.ai_suggestion_events ("workspaceId", "suggestionId", "createdAt");
