-- Keep every submitted handoff and its decision. A project references the exact accepted version.
ALTER TABLE public.contracts
    ADD CONSTRAINT "UQ_contracts_workspace_id" UNIQUE ("workspaceId", id);

CREATE TABLE public.contract_handoffs (
    "workspaceId" uuid NOT NULL,
    "contractId" uuid NOT NULL,
    version integer NOT NULL CHECK (version > 0),
    input jsonb NOT NULL,
    "contractScope" text NOT NULL,
    "contractSigningEvidence" text NOT NULL,
    "acceptanceContactName" text NOT NULL,
    "implementerName" text NOT NULL,
    "submittedAt" timestamptz NOT NULL DEFAULT now(),
    "submittedBy" jsonb NOT NULL,
    decision text,
    feedback text,
    "decidedAt" timestamptz,
    "decidedBy" jsonb,
    PRIMARY KEY ("workspaceId", "contractId", version),
    FOREIGN KEY ("workspaceId", "contractId")
        REFERENCES public.contracts ("workspaceId", id) ON DELETE CASCADE,
    CONSTRAINT "CHK_handoff_decision" CHECK (
        (decision IS NULL AND feedback IS NULL AND "decidedAt" IS NULL AND "decidedBy" IS NULL)
        OR (decision IS NOT NULL AND "decidedAt" IS NOT NULL AND "decidedBy" IS NOT NULL AND (
            (decision = 'accepted' AND feedback IS NULL)
            OR (decision = 'returned' AND feedback IS NOT NULL AND btrim(feedback) <> '')
        ))
    ),
    UNIQUE ("workspaceId", "contractId", version, decision)
);

CREATE TABLE public.delivery_projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "contractId" uuid NOT NULL,
    "handoffVersion" integer NOT NULL,
    "handoffDecision" text NOT NULL DEFAULT 'accepted' CHECK ("handoffDecision" = 'accepted'),
    "goLive" jsonb,
    acceptance jsonb,
    UNIQUE ("workspaceId", "contractId"),
    FOREIGN KEY ("workspaceId", "contractId", "handoffVersion", "handoffDecision")
        REFERENCES public.contract_handoffs ("workspaceId", "contractId", version, decision) ON DELETE CASCADE,
    CONSTRAINT "CHK_delivery_acceptance" CHECK (
        acceptance IS NULL OR ("goLive" IS NOT NULL AND acceptance->>'on' >= "goLive"->>'on')
    )
);

ALTER TABLE public.delivery_projects
    ADD COLUMN "valueReview" jsonb,
    ADD CONSTRAINT "CHK_delivery_value_review" CHECK (
        "valueReview" IS NULL OR (acceptance IS NOT NULL AND "valueReview"->>'on' >= acceptance->>'on')
    );

ALTER TABLE public.contracts
    ADD CONSTRAINT "UQ_contracts_workspace_id_company" UNIQUE ("workspaceId", id, "companyId"),
    ADD CONSTRAINT "UQ_contracts_workspace_id_company_opportunity" UNIQUE ("workspaceId", id, "companyId", "opportunityId");

CREATE TABLE public.contract_sales (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "originalContractId" uuid NOT NULL,
    "companyId" uuid NOT NULL,
    "opportunityId" uuid NOT NULL UNIQUE,
    "successorContractId" uuid UNIQUE,
    kind text NOT NULL CHECK (kind IN ('renewal', 'expansion')),
    "cycleEndsOn" date NOT NULL,
    "originalAnnualFee" numeric(12,2) NOT NULL CHECK ("originalAnnualFee" >= 0),
    site text,
    scope text NOT NULL CHECK (btrim(scope) <> ''),
    "createdBy" jsonb NOT NULL,
    "createdAt" timestamptz NOT NULL DEFAULT now(),
    "declinedOn" date,
    "declineEvidence" text,
    "declinedBy" jsonb,
    "declinedAt" timestamptz,
    FOREIGN KEY ("workspaceId", "originalContractId", "companyId")
        REFERENCES public.contracts ("workspaceId", id, "companyId") ON DELETE CASCADE,
    CONSTRAINT "FK_contract_sales_opportunity" FOREIGN KEY ("workspaceId", "opportunityId", "companyId")
        REFERENCES public.opportunities ("workspaceId", id, "companyId"),
    FOREIGN KEY ("workspaceId", "successorContractId", "companyId", "opportunityId")
        REFERENCES public.contracts ("workspaceId", id, "companyId", "opportunityId"),
    CHECK ("successorContractId" IS NULL OR "successorContractId" <> "originalContractId"),
    CHECK ((kind = 'renewal' AND site IS NULL) OR (kind = 'expansion' AND site IS NOT NULL AND btrim(site) <> '')),
    CHECK (
        ("declinedOn" IS NULL AND "declineEvidence" IS NULL AND "declinedBy" IS NULL AND "declinedAt" IS NULL)
        OR (kind = 'renewal' AND "declinedOn" IS NOT NULL AND "declineEvidence" IS NOT NULL
            AND "declinedBy" IS NOT NULL AND "declinedAt" IS NOT NULL AND btrim("declineEvidence") <> '')
    )
);

CREATE UNIQUE INDEX "UQ_contract_sales_renewal_cycle"
    ON public.contract_sales ("workspaceId", "originalContractId", "cycleEndsOn") WHERE kind = 'renewal';
CREATE UNIQUE INDEX "UQ_contract_sales_expansion_site"
    ON public.contract_sales ("workspaceId", "originalContractId", lower(btrim(site))) WHERE kind = 'expansion';
CREATE INDEX "IDX_contract_sales_workspace_company" ON public.contract_sales ("workspaceId", "companyId");

CREATE TABLE public.contract_term_approvals (
    "workspaceId" uuid NOT NULL,
    "contractId" uuid NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    terms jsonb NOT NULL,
    evidence text NOT NULL CHECK (btrim(evidence) <> ''),
    "approvedBy" jsonb NOT NULL,
    "approvedAt" timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY ("workspaceId", "contractId", revision),
    FOREIGN KEY ("workspaceId", "contractId")
        REFERENCES public.contracts ("workspaceId", id) ON DELETE CASCADE
);
