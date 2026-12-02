import { describe, expect, it } from 'vitest';
import { resolveWorkspace, workspaceEntryPath } from './workspace-selection';

const first = { id: 'first', name: '默认工作区', slug: 'default', role: 'owner' } as const;
const sandbox = { id: 'sandbox', name: '合同试点', slug: 'pilot', role: 'member' } as const;

describe('工作区选择', () => {
  it('只使用服务端返回的成员工作区，并保留授权的上次选择', () => {
    expect(resolveWorkspace([first, sandbox], null, 'sandbox')).toEqual(sandbox);
    expect(resolveWorkspace([first], null, 'sandbox')).toEqual(first);
    expect(resolveWorkspace([], null, 'sandbox')).toBeNull();
  });

  it('验证显式选择，失去访问时回退', () => {
    expect(resolveWorkspace([first, sandbox], 'sandbox', 'first')).toEqual(sandbox);
    expect(resolveWorkspace([first, sandbox], 'another-profile', 'sandbox')).toEqual(sandbox);
  });

  it('切换空间后返回集合路径，避免携带原合同 ID', () => {
    expect(workspaceEntryPath('/contracts/id/lifecycle')).toBe('/contracts');
    expect(workspaceEntryPath('/dashboard')).toBe('/dashboard');
  });
});
