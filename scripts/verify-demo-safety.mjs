#!/usr/bin/env node
// Destructive integration test: use a newly created, dedicated database ending in _regression.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const db = (await client.query('SELECT current_database() AS name')).rows[0].name;
  assert.match(db, /^orbit_demo_[a-z0-9_]+_regression$/);
  assert.equal(process.env.ORBIT_DEMO_DATABASE_NAME, db);
  const run = (script, args = [], env = {}) => {
    const result = spawnSync(process.execPath, [script, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });
    return result;
  };
  assert.equal(run('scripts/db-migrate.mjs').status, 0);
  assert.equal(run('scripts/seed-demo.mjs').status, 0);
  const ws = (await client.query("SELECT id FROM workspaces WHERE slug='default'")).rows[0].id;
  const empty = (await client.query("SELECT id FROM workspaces WHERE slug='empty-demo'")).rows[0].id;
  const company = (await client.query('SELECT id FROM companies WHERE "workspaceId"=$1 LIMIT 1', [ws])).rows[0].id;
  await client.query('UPDATE companies SET name=$1 WHERE id=$2', ['edited', company]);
  await client.query('INSERT INTO contracts ("workspaceId", "companyId", number, name) VALUES ($1,$2,$3,$4)', [ws, company, 'regression', 'regression']);
  const third = '00000000-0000-4000-8000-0000000000e1';
  await client.query("INSERT INTO workspaces (id,name,slug) VALUES ($1,'third','third')", [third]);
  await client.query('INSERT INTO companies (name,"workspaceId") VALUES ($1,$2),($1,$3)', ['retained', empty, third]);
  const opportunity = (await client.query('SELECT id FROM opportunities WHERE "workspaceId"=$1 LIMIT 1', [ws])).rows[0].id;
  await client.query(`INSERT INTO leads ("workspaceId",title,channel,"sourceReference","sourceExcerpt","opportunityId","convertedAt") VALUES ($1,'lead','test','converted','source',$2,now())`, [ws, opportunity]);
  const personId = (await client.query('SELECT id FROM people WHERE "workspaceId"=$1 LIMIT 1', [ws])).rows[0].id;
  await client.query(`INSERT INTO procurement_roles ("workspaceId","opportunityId","personId",role) VALUES ($1,$2,$3,'advisor')`, [ws, opportunity, personId]);
  await client.query(`INSERT INTO deal_discovery ("workspaceId","opportunityId","updatedById") VALUES ($1,$2,$3)`, [ws, opportunity, '00000000-0000-0000-0000-000000000000']);
  await client.query(`INSERT INTO leads ("workspaceId",title,channel,"sourceReference","sourceExcerpt") VALUES ($1,'third lead','test','third','source')`, [third]);
  const contractId = (await client.query('SELECT id FROM contracts WHERE number=$1', ['regression'])).rows[0].id;
  await client.query(`INSERT INTO contract_handoffs ("workspaceId","contractId",version,input,"contractScope","contractSigningEvidence","acceptanceContactName","implementerName","submittedBy",decision,"decidedAt","decidedBy") VALUES ($1,$2,1,'{}','scope','evidence','contact','owner','{}','accepted',now(),'{}')`, [ws, contractId]);
  await client.query(`INSERT INTO delivery_projects ("workspaceId","contractId","handoffVersion") VALUES ($1,$2,1)`, [ws, contractId]);
  await client.query(`INSERT INTO contract_term_approvals ("workspaceId","contractId",revision,terms,evidence,"approvedBy") VALUES ($1,$2,1,'{}','approval','{}')`, [ws, contractId]);
  await client.query(`INSERT INTO contract_sales ("workspaceId","originalContractId","companyId","opportunityId",kind,"cycleEndsOn","originalAnnualFee",scope,"createdBy") VALUES ($1,$2,$3,$4,'renewal','2025-12-31',120000,'scope','{}')`, [ws, contractId, company, opportunity]);
  await client.query(`INSERT INTO contract_scope_changes ("workspaceId","contractId",reference,"occurredOn",site,"requestedScope",evidence,"recordedBy") VALUES ($1,$2,'change','2025-01-01','site','scope','evidence','{}')`, [ws, contractId]);
  const signal = (await client.query(`INSERT INTO delivery_usage_signals ("workspaceId","contractId","sourceType","sourceName","sourceRecord","observedAt","activeLines",evidence,"recordedBy") VALUES ($1,$2,'manual','source','record',now(),1,'evidence','{}') RETURNING id`, [ws, contractId])).rows[0].id;
  await client.query(`INSERT INTO delivery_risk_followups ("workspaceId","contractId","signalId",kind,owner,cause,"nextStep","reviewOn","recordedBy") VALUES ($1,$2,$3,'stale','{}','cause','next','2026-12-31','{}')`, [ws, contractId, signal]);
  const suggestion = (await client.query(`INSERT INTO ai_suggestions ("workspaceId","opportunityId","companyId","sourceReference","occurredOn","sourceText","submittedBy",mode,status,"targetRevision","beforeValues",changes) VALUES ($1,$2,$3,'test','2025-01-01','source','{}','fixture','pending',0,'{}','[]') RETURNING id`, [ws, opportunity, company])).rows[0].id;
  await client.query(`INSERT INTO ai_suggestion_events ("workspaceId","suggestionId",channel,"actorId",actor,input,"priorState",result) VALUES ($1,$2,'web',$3,'{}','{}','{}','{}')`, [ws, suggestion, '00000000-0000-0000-0000-000000000000']);
  await client.query(`INSERT INTO workspace_invitations ("workspaceId",email,"tokenHash","invitedById","expiresAt") VALUES ($1,'test@example.invalid','regression-only',$2,now() + interval '1 day')`, [ws, '00000000-0000-0000-0000-000000000000']);
  await client.query("UPDATE memberships SET role='member' WHERE \"userId\"=$1 AND \"workspaceId\"=$2", ['00000000-0000-0000-0000-000000000000', ws]);
  await client.query('DELETE FROM memberships WHERE "userId"=$1 AND "workspaceId"=$2', ['00000000-0000-4000-8000-0000000000c1', empty]);
  assert.equal(run('scripts/seed-demo.mjs').status, 0);
  assert.equal((await client.query("SELECT count(*)::int AS n FROM companies WHERE name IN ('edited','retained')")).rows[0].n, 3);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM contracts')).rows[0].n, 1);
  assert.equal((await client.query('SELECT role FROM memberships WHERE \"userId\"=$1 AND \"workspaceId\"=$2', ['00000000-0000-0000-0000-000000000000', ws])).rows[0].role, 'member');
  assert.equal((await client.query('SELECT count(*)::int AS n FROM memberships WHERE "userId"=$1 AND "workspaceId"=$2', ['00000000-0000-4000-8000-0000000000c1', empty])).rows[0].n, 0);
  assert.notEqual(run('scripts/reset-demo.mjs', ['--yes'], { ORBIT_DEMO_DATABASE_NAME: 'wrong' }).status, 0);
  const dry = run('scripts/reset-demo.mjs', ['--dry-run']);
  assert.equal(dry.status, 0);
  assert.match(dry.stdout, /contracts\s+1 行/);
  assert.match(dry.stdout, /leads\s+1 行/);
  assert.match(dry.stdout, /contract_scope_changes\s+1 行/);
  assert.match(dry.stdout, /delivery_usage_signals\s+1 行/);
  assert.match(dry.stdout, /delivery_risk_followups\s+1 行/);
  assert.match(dry.stdout, /ai_suggestions\s+1 行/);
  assert.match(dry.stdout, /ai_suggestion_events\s+1 行/);
  assert.match(dry.stdout, /procurement_roles\s+1 行/);
  assert.match(dry.stdout, /deal_discovery\s+1 行/);
  assert.match(dry.stdout, /contract_handoffs\s+1 行/);
  assert.match(dry.stdout, /delivery_projects\s+1 行/);
  assert.match(dry.stdout, /contract_sales\s+1 行/);
  assert.match(dry.stdout, /contract_term_approvals\s+1 行/);
  assert.equal(run('scripts/reset-demo.mjs', ['--yes']).status, 0);
  assert.equal((await client.query("SELECT count(*)::int AS n FROM companies WHERE name='retained' AND \"workspaceId\"=$1", [third])).rows[0].n, 1);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM contracts')).rows[0].n, 0);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM leads WHERE \"workspaceId\"=$1', [third])).rows[0].n, 1);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM delivery_projects')).rows[0].n, 0);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM ai_suggestions')).rows[0].n, 0);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM ai_suggestion_events')).rows[0].n, 0);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM workspace_invitations')).rows[0].n, 1);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM contract_handoffs')).rows[0].n, 0);
  console.log('PASS: seed preservation, revoked membership, target guard, dry-run and workspace reset');
} finally {
  await client.end();
}
