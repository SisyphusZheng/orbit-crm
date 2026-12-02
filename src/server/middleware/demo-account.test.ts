import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiEnv } from '../api/context';
import { aiSuggestionsRouter } from '../api/routes/ai-suggestions';
import { contractsRouter } from '../api/routes/contracts';
import { emailsRouter } from '../api/routes/emails';
import { workspaceInvitationsRouter } from '../api/routes/workspace-invitations';
import { workspacesRouter } from '../api/routes/workspaces';
import { Membership } from '../entities/membership';
import { Workspace } from '../entities/workspace';
import { AppError } from '../errors';
import { demoWorkspaceForProfile, readDemoAccountConfig } from './demo-account';
import { workspaceMiddleware } from './workspace';

const writes = vi.hoisted(() => ({
  createWorkspace: vi.fn(), createInvitation: vi.fn(), acceptInvitation: vi.fn(), offboardMember: vi.fn(),
  updateWorkspaceTimeZone: vi.fn(), sendEmail: vi.fn(), submitMinutes: vi.fn(), signContract: vi.fn(),
  applySalesAction: vi.fn(),
}));
vi.mock('../services/workspace.service', async (original) => ({
  ...await original<typeof import('../services/workspace.service')>(),
  createWorkspace: writes.createWorkspace,
  updateWorkspaceTimeZone: writes.updateWorkspaceTimeZone,
  listWorkspaceMembers: () => [],
}));
vi.mock('../services/workspace-invitation.service', () => ({
  createInvitation: writes.createInvitation, acceptInvitation: writes.acceptInvitation,
}));
vi.mock('../services/workspace-offboarding.service', () => ({ offboardMember: writes.offboardMember }));
vi.mock('../services/email.service', () => ({ sendEmail: writes.sendEmail, listEmails: () => [] }));
vi.mock('../services/ai-suggestion.service', () => ({
  listMinutesSuggestions: () => ({ localModelAvailable: true }),
  submitMinutes: writes.submitMinutes,
}));
vi.mock('../services/contract.service', () => ({ signContract: writes.signContract }));
vi.mock('../services/lifecycle-sales.service', () => ({ applySalesAction: writes.applySalesAction }));

const demoProfile = 'afb66d4e-5452-4e84-b632-bbaa83ff6e8d';
const ordinaryProfile = 'b18a27db-f51e-4222-8dbb-d50735e2563f';
const demoWorkspace = '94cd0f77-0dab-4143-b50e-1b80d8f8fd3a';
const otherWorkspace = 'bfefaae4-2649-45a5-ad88-255f01e100a0';
const record = '9f30d733-a5ea-4027-9bf5-c6dbcfbf6185';

beforeEach(() => {
  vi.stubEnv('APP_ENV', 'production');
  vi.stubEnv('DEMO_PROFILE_ID', demoProfile);
  vi.stubEnv('DEMO_WORKSPACE_ID', demoWorkspace);
});
afterEach(() => vi.unstubAllEnvs());

function appFor(profileId: string, enrolledInDemo = true) {
  const memberships = [
    { workspaceId: otherWorkspace, role: 'admin' },
    ...(enrolledInDemo ? [{ workspaceId: demoWorkspace, role: 'admin' }] : []),
  ];
  const db = {
    getRepository: (entity: unknown) => {
      if (entity === Membership) {
        return { find: async ({ where }: { where: { workspaceId?: string } }) =>
          memberships.filter((membership) => !where.workspaceId || where.workspaceId === membership.workspaceId),
        };
      }
      if (entity === Workspace) {
        return {
          findOneBy: async ({ id }: { id: string }) => ({ id, timeZone: 'Asia/Shanghai' }),
          find: async ({ where }: { where: { id: { value: string[] } } }) =>
            where.id.value.map((id) => ({ id, name: id, slug: id, timeZone: 'Asia/Shanghai' })),
        };
      }
      throw new Error('Unexpected test repository');
    },
  } as unknown as ApiEnv['Variables']['db'];
  const app = new Hono<ApiEnv>().basePath('/api');
  app.onError((error, c) => {
    if (error instanceof AppError) return c.json({ error: error.message }, error.status as ContentfulStatusCode);
    throw error;
  });
  app.use('*', async (c, next) => {
    c.set('db', db);
    c.set('profile', { id: profileId, name: null, email: 'fixture@example.test', createdAt: new Date() });
    c.set('demoWorkspaceId', demoWorkspaceForProfile(profileId));
    await next();
  });
  app.use('*', workspaceMiddleware);
  app.get('/scope', (c) => c.json({ id: c.var.workspace.id, role: c.var.workspaceRole }));
  app.route('/workspaces', workspacesRouter);
  app.route('/workspace-invitations', workspaceInvitationsRouter);
  app.route('/emails', emailsRouter);
  app.route('/contracts', contractsRouter);
  app.route('/opportunities/:id/suggestions', aiSuggestionsRouter);
  return app;
}

function write(method: string, body: object) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const suggestions = `/api/opportunities/${record}/suggestions`;
const minutes = { sourceReference: 'fixture', occurredOn: '2026-01-01', sourceText: '客户需求：保留一条线', authorized: true };

describe('公网演示身份', () => {
  it('成对校验运行时 UUID，并且仅命中指定身份', () => {
    expect(demoWorkspaceForProfile(demoProfile)).toBe(demoWorkspace);
    expect(demoWorkspaceForProfile(ordinaryProfile)).toBeNull();
    vi.stubEnv('DEMO_WORKSPACE_ID', '');
    expect(() => readDemoAccountConfig()).toThrow(/DEMO_PROFILE_ID.*DEMO_WORKSPACE_ID/);
    vi.stubEnv('DEMO_WORKSPACE_ID', 'invalid');
    expect(() => readDemoAccountConfig()).toThrow();
    vi.stubEnv('DEMO_PROFILE_ID', '');
    vi.stubEnv('DEMO_WORKSPACE_ID', '');
    expect(readDemoAccountConfig()).toBeNull();
  });

  it('只列出和选中演示工作区，生产调试请求头不覆盖角色', async () => {
    const app = appFor(demoProfile);
    expect(await (await app.request('/api/workspaces')).json()).toEqual([
      expect.objectContaining({ id: demoWorkspace, role: 'admin' }),
    ]);
    expect(await (await app.request('/api/scope', { headers: { 'X-Debug-Role': 'owner', 'X-Debug-Profile-Id': ordinaryProfile } })).json())
      .toEqual({ id: demoWorkspace, role: 'admin' });
    expect((await app.request('/api/scope', { headers: { 'X-Workspace-Id': otherWorkspace } })).status).toBe(403);
    expect(await (await app.request('/api/scope', { headers: { 'X-Workspace-Id': demoWorkspace.toUpperCase() } })).json())
      .toEqual({ id: demoWorkspace, role: 'admin' });
  });

  it('没有目标工作区成员关系时不会回退到其他租户', async () => {
    const app = appFor(demoProfile, false);
    expect((await app.request('/api/scope')).status).toBe(403);
    expect(await (await app.request('/api/workspaces')).json()).toEqual([]);
  });

  it('阻止工作区治理、邀请（含上下文豁免的接受）、发信及访问模型服务', async () => {
    const app = appFor(demoProfile);
    const cases = [
      ['/api/workspaces', write('POST', { name: '新工作区' })],
      ['/api/workspaces/time-zone', write('PATCH', { timeZone: 'UTC' })],
      ['/api/workspaces/members/offboard', write('POST', { departingId: demoProfile, replacementId: ordinaryProfile })],
      ['/api/workspace-invitations', write('POST', { email: 'other@example.test' })],
      ['/api/workspace-invitations/accept', write('POST', { token: 'e'.repeat(64) })],
      ['/api/emails', write('POST', { targetType: 'company', targetId: record, to: 'other@example.test', subject: '主题', body: '内容' })],
      [suggestions, write('POST', { ...minutes, mode: 'local_model' })],
    ] as const;
    for (const [path, init] of cases) expect((await app.request(path, init)).status, path).toBe(403);
    for (const mutate of Object.values(writes)) expect(mutate).not.toHaveBeenCalled();
    expect((await (await app.request(suggestions)).json()).localModelAvailable).toBe(false);
  });

  it('保留成员列表、管理员签署/续约及模拟纪要', async () => {
    const app = appFor(demoProfile);
    writes.signContract.mockResolvedValue({ id: record, revision: 2 });
    writes.applySalesAction.mockResolvedValue({ id: record });
    writes.submitMinutes.mockResolvedValue({ created: true });
    expect((await app.request('/api/workspaces/members')).status).toBe(200);
    expect((await app.request(`/api/contracts/${record}/sign`, write('POST', {
      signingEvidence: '用户登记', signedOn: '2026-01-01', revision: 1,
    }))).status).toBe(200);
    expect((await app.request(`/api/contracts/${record}/lifecycle/sales`, write('POST', { action: 'open_renewal' }))).status).toBe(200);
    expect((await app.request(suggestions, write('POST', { ...minutes, mode: 'fixture' }))).status).toBe(201);
    expect(writes.signContract.mock.calls[0].slice(1, 3)).toEqual([demoWorkspace, record]);
    expect(writes.applySalesAction.mock.calls[0][1]).toMatchObject({ workspaceId: demoWorkspace, role: 'admin' });
  });

  it('普通账号保留完整工作区及管理员能力', async () => {
    const app = appFor(ordinaryProfile);
    expect(await (await app.request('/api/workspaces')).json()).toHaveLength(2);
    expect(await (await app.request('/api/scope')).json()).toEqual({ id: otherWorkspace, role: 'admin' });
    writes.createWorkspace.mockResolvedValue({ id: record });
    expect((await app.request('/api/workspaces', write('POST', { name: '新工作区' }))).status).toBe(201);
    expect(writes.createWorkspace).toHaveBeenCalledOnce();
    expect((await (await app.request(suggestions)).json()).localModelAvailable).toBe(true);
  });
});
