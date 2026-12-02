ALTER TABLE public.leads
    ADD COLUMN "reviewOn" date,
    ADD COLUMN "discardReason" text,
    ADD CONSTRAINT "CHK_leads_disposition" CHECK (num_nonnulls("reviewOn", "discardReason", "opportunityId") <= 1);
