-- 合同引用保留归属。关联商机必须和合同属于同一家公司和工作区。
ALTER TABLE public.opportunities
    ADD CONSTRAINT "UQ_opportunities_workspace_id_company" UNIQUE ("workspaceId", id, "companyId");

CREATE TABLE public.contracts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "workspaceId" uuid NOT NULL,
    "companyId" uuid NOT NULL,
    "opportunityId" uuid,
    number text NOT NULL,
    name text NOT NULL,
    "annualFee" numeric(12,2),
    "startsOn" date,
    "endsOn" date,
    scope text,
    "signedOn" date,
    "signingEvidence" text,
    "signedById" uuid,
    revision integer NOT NULL DEFAULT 1,
    "createdAt" timestamp without time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp without time zone NOT NULL DEFAULT now(),
    CONSTRAINT "UQ_contracts_workspace_number" UNIQUE ("workspaceId", number),
    CONSTRAINT "FK_contracts_workspace" FOREIGN KEY ("workspaceId")
        REFERENCES public.workspaces (id) ON DELETE CASCADE,
    CONSTRAINT "FK_contracts_workspace_company" FOREIGN KEY ("workspaceId", "companyId")
        REFERENCES public.companies ("workspaceId", id) DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT "FK_contracts_workspace_opportunity_company" FOREIGN KEY ("workspaceId", "opportunityId", "companyId")
        REFERENCES public.opportunities ("workspaceId", id, "companyId") DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT "FK_contracts_signed_by" FOREIGN KEY ("signedById")
        REFERENCES public.profiles (id) ON DELETE SET NULL,
    CONSTRAINT "CHK_contracts_annual_fee" CHECK ("annualFee" >= 0 AND "annualFee" <= 9999999999.99),
    CONSTRAINT "CHK_contracts_dates" CHECK ("startsOn" <= "endsOn"),
    CONSTRAINT "CHK_contracts_signing" CHECK (
        ("signedOn" IS NULL AND "signingEvidence" IS NULL AND "signedById" IS NULL)
        OR ("signedOn" IS NOT NULL AND "signingEvidence" IS NOT NULL AND btrim("signingEvidence") <> ''
            AND "annualFee" IS NOT NULL AND "startsOn" IS NOT NULL AND "endsOn" IS NOT NULL
            AND scope IS NOT NULL AND btrim(scope) <> '')
    )
);

CREATE INDEX "IDX_contracts_workspace_created" ON public.contracts ("workspaceId", "createdAt", id);
CREATE INDEX "IDX_contracts_workspace_company" ON public.contracts ("workspaceId", "companyId");
CREATE INDEX "IDX_contracts_workspace_opportunity" ON public.contracts ("workspaceId", "opportunityId", "companyId");
CREATE INDEX "IDX_contracts_signed_by" ON public.contracts ("signedById");
