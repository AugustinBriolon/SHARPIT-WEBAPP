import { beforeEach, describe, expect, it, vi } from 'vitest';

const addPhysicalCheckin = vi.hoisted(() => vi.fn());
const syncPhysicalConditionObservation = vi.hoisted(() => vi.fn());
const syncConditionFromNote = vi.hoisted(() => vi.fn());

vi.mock('@sharpit/server/lib/queries', () => ({ addPhysicalCheckin }));
vi.mock('@sharpit/server/lib/observation/manual-observation-sync', () => ({
  syncPhysicalConditionObservation,
}));
vi.mock('@sharpit/server/lib/physical-health/sync-condition', () => ({ syncConditionFromNote }));

const { recordPhysicalCheckin } = await import('./record-checkin');

describe('recordPhysicalCheckin', () => {
  beforeEach(() => vi.clearAllMocks());

  it('stores the reading and syncs the observation and the condition', async () => {
    const note = { id: 'n1' };
    addPhysicalCheckin.mockResolvedValue(note);
    expect(await recordPhysicalCheckin('a1', 'n1', { severity: 2 })).toBe(note);
    expect(addPhysicalCheckin).toHaveBeenCalledWith('a1', 'n1', { severity: 2 });
    expect(syncPhysicalConditionObservation).toHaveBeenCalledWith(note);
    expect(syncConditionFromNote).toHaveBeenCalledWith(note);
  });

  it('syncs nothing for a note that is not the athlete’s', async () => {
    addPhysicalCheckin.mockResolvedValue(null);
    expect(await recordPhysicalCheckin('a1', 'other', { severity: 2 })).toBeNull();
    expect(syncPhysicalConditionObservation).not.toHaveBeenCalled();
  });
});
