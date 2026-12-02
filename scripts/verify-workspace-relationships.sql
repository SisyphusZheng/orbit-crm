-- Run against a disposable migrated database. The transaction leaves no fixtures.
BEGIN;

DO $$
DECLARE
    workspace_id uuid := '00000000-0000-4000-8000-0000000000aa';
    company_id uuid;
    person_id uuid;
    opportunity_id uuid;
    stage_id uuid;
    matched_constraints integer;
BEGIN
    SELECT count(*) INTO matched_constraints
    FROM (
        VALUES
            ('FK_people_workspace_company', 'people', 'companies', 'companyId'),
            ('FK_opportunities_workspace_company', 'opportunities', 'companies', 'companyId'),
            ('FK_opportunities_workspace_contact', 'opportunities', 'people', 'contactId'),
            ('FK_opportunities_workspace_stage', 'opportunities', 'pipeline_stages', 'stageId')
    ) AS expected(name, source_table, target_table, source_column)
    JOIN pg_catalog.pg_constraint AS fk
      ON fk.conname = expected.name
     AND fk.conrelid = to_regclass('public.' || expected.source_table)
     AND fk.confrelid = to_regclass('public.' || expected.target_table)
     AND fk.contype = 'f'
     AND fk.convalidated
    WHERE fk.conkey = ARRAY[
        (SELECT attnum FROM pg_catalog.pg_attribute
          WHERE attrelid = fk.conrelid AND attname = 'workspaceId'),
        (SELECT attnum FROM pg_catalog.pg_attribute
          WHERE attrelid = fk.conrelid AND attname = expected.source_column)
    ] AND fk.confkey = ARRAY[
        (SELECT attnum FROM pg_catalog.pg_attribute
          WHERE attrelid = fk.confrelid AND attname = 'workspaceId'),
        (SELECT attnum FROM pg_catalog.pg_attribute
          WHERE attrelid = fk.confrelid AND attname = 'id')
    ];

    IF matched_constraints <> 4 THEN
        RAISE EXCEPTION 'Expected four validated workspace relationship constraints';
    END IF;

    SELECT id INTO STRICT stage_id FROM public.pipeline_stages
    WHERE "workspaceId" = workspace_id
    ORDER BY position LIMIT 1;

    INSERT INTO public.companies ("workspaceId", name)
    VALUES (workspace_id, 'Workspace relationship fixture') RETURNING id INTO company_id;
    INSERT INTO public.people ("workspaceId", "companyId", "firstName")
    VALUES (workspace_id, company_id, 'Workspace fixture') RETURNING id INTO person_id;
    INSERT INTO public.opportunities ("workspaceId", "companyId", "contactId", "stageId", name)
    VALUES (workspace_id, company_id, person_id, stage_id, 'Workspace relationship fixture')
    RETURNING id INTO opportunity_id;

    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;

    DELETE FROM public.companies WHERE id = company_id;
    IF NOT EXISTS (
        SELECT 1 FROM public.people WHERE id = person_id
          AND "workspaceId" = workspace_id AND "companyId" IS NULL
    ) THEN
        RAISE EXCEPTION 'Deleting a company must clear its contact links';
    END IF;
    DELETE FROM public.people WHERE id = person_id;
    IF NOT EXISTS (
        SELECT 1 FROM public.opportunities WHERE id = opportunity_id
          AND "workspaceId" = workspace_id AND "companyId" IS NULL AND "contactId" IS NULL
    ) THEN
        RAISE EXCEPTION 'Deleting a company and contact must clear the opportunity links';
    END IF;
END
$$;

SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
