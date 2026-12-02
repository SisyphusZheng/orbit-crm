ALTER TABLE public.contract_sales
    ADD CONSTRAINT "UQ_contract_sales_origin_kind_id" UNIQUE ("workspaceId", "originalContractId", kind, id);

CREATE TABLE public.contract_scope_changes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "contractId" uuid NOT NULL,
    reference text NOT NULL,
    "occurredOn" date NOT NULL,
    site text NOT NULL,
    "requestedScope" text NOT NULL,
    evidence text NOT NULL,
    "recordedBy" jsonb NOT NULL,
    "recordedAt" timestamptz NOT NULL DEFAULT now(),
    "expansionId" uuid,
    "expansionKind" text NOT NULL DEFAULT 'expansion' CHECK ("expansionKind" = 'expansion'),
    "linkedBy" jsonb,
    "linkedAt" timestamptz,
    FOREIGN KEY ("workspaceId", "contractId") REFERENCES public.contracts ("workspaceId", id) ON DELETE CASCADE,
    FOREIGN KEY ("workspaceId", "contractId", "expansionKind", "expansionId")
        REFERENCES public.contract_sales ("workspaceId", "originalContractId", kind, id),
    UNIQUE ("workspaceId", "contractId", reference),
    CHECK (("expansionId" IS NULL AND "linkedBy" IS NULL AND "linkedAt" IS NULL)
        OR ("expansionId" IS NOT NULL AND "linkedBy" IS NOT NULL AND "linkedAt" IS NOT NULL))
);

CREATE TABLE public.delivery_usage_signals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "contractId" uuid NOT NULL,
    "sourceType" text NOT NULL CHECK ("sourceType" IN ('manual', 'fixture')),
    "sourceName" text NOT NULL,
    "sourceRecord" text NOT NULL,
    "observedAt" timestamptz NOT NULL,
    "activeLines" integer NOT NULL CHECK ("activeLines" >= 0),
    evidence text NOT NULL,
    "recordedBy" jsonb NOT NULL,
    "recordedAt" timestamptz NOT NULL DEFAULT now(),
    UNIQUE ("workspaceId", "contractId", id),
    UNIQUE ("workspaceId", "contractId", "sourceType", "sourceName", "sourceRecord"),
    FOREIGN KEY ("workspaceId", "contractId") REFERENCES public.delivery_projects ("workspaceId", "contractId") ON DELETE CASCADE
);

CREATE INDEX "IDX_delivery_usage_signals_source_time"
    ON public.delivery_usage_signals ("workspaceId", "contractId", "sourceType", "sourceName", "observedAt" DESC);

CREATE TABLE public.delivery_risk_followups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "contractId" uuid NOT NULL,
    "signalId" uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('decline', 'stale')),
    owner jsonb NOT NULL,
    cause text NOT NULL,
    "nextStep" text NOT NULL,
    "reviewOn" date NOT NULL,
    "recordedBy" jsonb NOT NULL,
    "recordedAt" timestamptz NOT NULL DEFAULT now(),
    review jsonb,
    UNIQUE ("workspaceId", "contractId", "signalId", kind),
    FOREIGN KEY ("workspaceId", "contractId", "signalId")
        REFERENCES public.delivery_usage_signals ("workspaceId", "contractId", id) ON DELETE CASCADE
);
