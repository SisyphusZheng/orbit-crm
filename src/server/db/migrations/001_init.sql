--
-- Orbit CRM 初始 schema（由本地 PG 17 pg_dump --schema-only --no-owner --no-privileges 生成）
-- 生成方式见 scripts/db-migrate.mjs 顶部注释；请勿手工改列定义，schema 变更请新增 002_*.sql。
--
-- 与 pg_dump 原始产物的差异（为可移植性做的 3 处修改）：
--   1. 移除 psql 专有的 \restrict / \unrestrict 元命令（node-postgres 不支持）；
--   2. CREATE SCHEMA public -> CREATE SCHEMA IF NOT EXISTS public（新库默认已有 public）；
--   3. uuid_generate_v4() -> gen_random_uuid()（PG13+ 内置，避免依赖 uuid-ossp 扩展权限）。
--
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12 (Homebrew)
-- Dumped by pg_dump version 17.12 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "targetType" text NOT NULL,
    "targetId" uuid NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    meta jsonb,
    "actorId" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    domain text,
    industry text,
    phone text,
    website text,
    address text,
    employees integer,
    "customFields" jsonb,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: emails; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.emails (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    direction text NOT NULL,
    "fromAddr" text NOT NULL,
    "toAddr" text NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    "isHtml" boolean DEFAULT false NOT NULL,
    status text DEFAULT 'sent'::text NOT NULL,
    "providerMessageId" text,
    "targetType" text,
    "targetId" uuid,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: favorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.favorites (
    id uuid NOT NULL,
    "userId" text NOT NULL,
    "targetType" text NOT NULL,
    "targetId" uuid NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "targetType" text NOT NULL,
    "targetId" uuid NOT NULL,
    body text NOT NULL,
    "authorId" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: opportunities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.opportunities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    amount numeric(12,2),
    "stageId" uuid NOT NULL,
    "companyId" uuid,
    "contactId" uuid,
    "expectedCloseDate" date,
    "customFields" jsonb,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "stageEnteredAt" timestamp with time zone,
    "closedAt" timestamp with time zone,
    "lostReason" text
);


--
-- Name: people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.people (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "firstName" text NOT NULL,
    "lastName" text,
    email text,
    phone text,
    "jobTitle" text,
    "companyId" uuid,
    "customFields" jsonb,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: pipeline_stages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pipeline_stages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    "position" integer NOT NULL,
    "isWon" boolean DEFAULT false NOT NULL,
    "isLost" boolean DEFAULT false NOT NULL,
    color text
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    email text NOT NULL,
    name text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    body text,
    "targetType" text,
    "targetId" uuid,
    "dueAt" timestamp with time zone,
    status text DEFAULT 'open'::text NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: opportunities PK_4bd9cd12ddc0ff48a5a97ddebce; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opportunities
    ADD CONSTRAINT "PK_4bd9cd12ddc0ff48a5a97ddebce" PRIMARY KEY (id);


--
-- Name: activities PK_7f4004429f731ffb9c88eb486a8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT "PK_7f4004429f731ffb9c88eb486a8" PRIMARY KEY (id);


--
-- Name: favorites PK_890818d27523748dd36a4d1bdc8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT "PK_890818d27523748dd36a4d1bdc8" PRIMARY KEY (id);


--
-- Name: tasks PK_8d12ff38fcc62aaba2cab748772; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT "PK_8d12ff38fcc62aaba2cab748772" PRIMARY KEY (id);


--
-- Name: profiles PK_8e520eb4da7dc01d0e190447c8e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT "PK_8e520eb4da7dc01d0e190447c8e" PRIMARY KEY (id);


--
-- Name: pipeline_stages PK_92e43270eace072ad5182fc08e2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_stages
    ADD CONSTRAINT "PK_92e43270eace072ad5182fc08e2" PRIMARY KEY (id);


--
-- Name: emails PK_a54dcebef8d05dca7e839749571; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.emails
    ADD CONSTRAINT "PK_a54dcebef8d05dca7e839749571" PRIMARY KEY (id);


--
-- Name: people PK_aa866e71353ee94c6cc51059c5b; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT "PK_aa866e71353ee94c6cc51059c5b" PRIMARY KEY (id);


--
-- Name: notes PK_af6206538ea96c4e77e9f400c3d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT "PK_af6206538ea96c4e77e9f400c3d" PRIMARY KEY (id);


--
-- Name: companies PK_d4bc3e82a314fa9e29f652c2c22; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT "PK_d4bc3e82a314fa9e29f652c2c22" PRIMARY KEY (id);


--
-- Name: profiles UQ_5b49bd22c967ce2829ca8f17720; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT "UQ_5b49bd22c967ce2829ca8f17720" UNIQUE (email);


--
-- Name: IDX_0fee0d2ed431ff97cf4253b388; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_0fee0d2ed431ff97cf4253b388" ON public.favorites USING btree ("userId", "targetType", "targetId");


--
-- Name: IDX_14e610d609c33bfe2347961317; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_14e610d609c33bfe2347961317" ON public.activities USING btree ("targetId");


--
-- Name: IDX_1e5bd93747ebc362224b9257f0; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_1e5bd93747ebc362224b9257f0" ON public.emails USING btree ("providerMessageId");


--
-- Name: IDX_273ec80287e65200f5420808cb; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_273ec80287e65200f5420808cb" ON public.tasks USING btree ("targetId");


--
-- Name: IDX_6d3be612273ead177d56758a6b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_6d3be612273ead177d56758a6b" ON public.opportunities USING btree ("stageId");


--
-- Name: IDX_77df876101593f89380bf92f07; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_77df876101593f89380bf92f07" ON public.notes USING btree ("targetType");


--
-- Name: IDX_95de3d82929abb75f417adfe91; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_95de3d82929abb75f417adfe91" ON public.people USING btree ("companyId");


--
-- Name: IDX_aed907f0b3f0e2328ea1b5f3ce; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_aed907f0b3f0e2328ea1b5f3ce" ON public.notes USING btree ("targetId");


--
-- Name: IDX_bde8e02f1d399fd2087d0052d0; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_bde8e02f1d399fd2087d0052d0" ON public.activities USING btree ("targetType", "targetId", "createdAt");


--
-- Name: IDX_be657f80d27287715b533b080f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_be657f80d27287715b533b080f" ON public.opportunities USING btree ("companyId");


--
-- Name: IDX_c44d16c89bdf1176ff5b251879; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c44d16c89bdf1176ff5b251879" ON public.emails USING btree ("targetType");


--
-- Name: IDX_cf6ef3f16178842c84d2813379; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cf6ef3f16178842c84d2813379" ON public.emails USING btree ("targetId");


--
-- Name: IDX_cfd2cb3ff234518149bb5817de; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cfd2cb3ff234518149bb5817de" ON public.tasks USING btree ("targetType");


--
-- Name: IDX_e747534006c6e3c2f09939da60; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e747534006c6e3c2f09939da60" ON public.favorites USING btree ("userId");


--
-- Name: IDX_eec069e7a59d049ddde657b6fe; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_eec069e7a59d049ddde657b6fe" ON public.emails USING btree ("targetType", "targetId", "createdAt");


--
-- Name: opportunities FK_6d3be612273ead177d56758a6b3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opportunities
    ADD CONSTRAINT "FK_6d3be612273ead177d56758a6b3" FOREIGN KEY ("stageId") REFERENCES public.pipeline_stages(id) ON DELETE RESTRICT;


--
-- Name: opportunities FK_92cf2364809f569050524c72915; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opportunities
    ADD CONSTRAINT "FK_92cf2364809f569050524c72915" FOREIGN KEY ("contactId") REFERENCES public.people(id) ON DELETE SET NULL;


--
-- Name: people FK_95de3d82929abb75f417adfe91d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT "FK_95de3d82929abb75f417adfe91d" FOREIGN KEY ("companyId") REFERENCES public.companies(id) ON DELETE SET NULL;


--
-- Name: opportunities FK_be657f80d27287715b533b080fa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.opportunities
    ADD CONSTRAINT "FK_be657f80d27287715b533b080fa" FOREIGN KEY ("companyId") REFERENCES public.companies(id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--


--
-- 默认销售管道阶段（幂等：仅在表为空时插入；固定 UUID 便于跨环境对齐）
-- Workers 生产不再在请求路径里 ensureSeed，阶段数据由本迁移负责。
--
INSERT INTO public.pipeline_stages (id, name, "position", "isWon", "isLost", color)
SELECT * FROM (VALUES
    ('00000000-0000-4000-8000-000000000001'::uuid, 'Lead',        1, false, false, '#a3a3a3'),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'Qualified',   2, false, false, '#f59e0b'),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'Meeting',     3, false, false, '#3b82f6'),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'Proposal',    4, false, false, '#8b5cf6'),
    ('00000000-0000-4000-8000-000000000005'::uuid, 'Negotiation', 5, false, false, '#ec4899'),
    ('00000000-0000-4000-8000-000000000006'::uuid, 'Won',         6, true,  false, '#10b981'),
    ('00000000-0000-4000-8000-000000000007'::uuid, 'Lost',        7, false, true,  '#ef4444')
) AS v(id, name, "position", "isWon", "isLost", color)
WHERE NOT EXISTS (SELECT 1 FROM public.pipeline_stages);
