-- 在写入层之外约束公司、联系人和商机阶段的工作区归属。
-- 若存量关联违反归属约束，迁移事务回滚，保留原始数据供人工核对。
ALTER TABLE public.companies
    ADD CONSTRAINT "UQ_companies_workspace_id" UNIQUE ("workspaceId", id);

ALTER TABLE public.people
    ADD CONSTRAINT "UQ_people_workspace_id" UNIQUE ("workspaceId", id);

ALTER TABLE public.pipeline_stages
    ADD CONSTRAINT "UQ_pipeline_stages_workspace_id" UNIQUE ("workspaceId", id);

CREATE INDEX "IDX_opportunities_contactId" ON public.opportunities ("contactId");

-- 单列外键继续负责 SET NULL；复合外键在提交时检查，避免清空 workspaceId。
ALTER TABLE public.people
    ADD CONSTRAINT "FK_people_workspace_company"
    FOREIGN KEY ("workspaceId", "companyId")
    REFERENCES public.companies ("workspaceId", id)
    DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE public.opportunities
    ADD CONSTRAINT "FK_opportunities_workspace_company"
    FOREIGN KEY ("workspaceId", "companyId")
    REFERENCES public.companies ("workspaceId", id)
    DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT "FK_opportunities_workspace_contact"
    FOREIGN KEY ("workspaceId", "contactId")
    REFERENCES public.people ("workspaceId", id)
    DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT "FK_opportunities_workspace_stage"
    FOREIGN KEY ("workspaceId", "stageId")
    REFERENCES public.pipeline_stages ("workspaceId", id)
    ON DELETE RESTRICT;
