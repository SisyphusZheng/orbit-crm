import { describe, expect, it } from 'vitest';
import { signalState } from './lifecycle-signals';

describe('service usage signal', () => {
  const now = new Date('2026-12-02T03:00:00Z');
  const latest = { observedAt: '2026-12-01T03:00:00Z', activeLines: 2 };
  it('separates a fresh usage decline from missing recent observations', () => {
    expect(signalState(latest, 6, now)).toBe('decline');
    expect(signalState({ ...latest, observedAt: '2026-11-24T02:59:59Z' }, 6, now)).toBe('stale');
    expect(signalState({ ...latest, observedAt: '2026-11-25T03:00:00Z' }, 6, now)).toBe('decline');
  });
  it('does not infer a decline without a baseline', () => {
    expect(signalState(latest, null, now)).toBe('current');
    expect(signalState(latest, 2, now)).toBe('current');
  });
});
