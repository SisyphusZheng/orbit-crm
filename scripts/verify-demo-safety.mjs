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
  assert.equal(run('scripts/reset-demo.mjs', ['--yes']).status, 0);
  assert.equal((await client.query("SELECT count(*)::int AS n FROM companies WHERE name='retained' AND \"workspaceId\"=$1", [third])).rows[0].n, 1);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM contracts')).rows[0].n, 0);
  console.log('PASS: seed preservation, revoked membership, target guard, dry-run and workspace reset');
} finally {
  await client.end();
}
