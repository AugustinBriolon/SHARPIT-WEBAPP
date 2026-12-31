import { beforeEach, describe, expect, it, vi } from 'vitest';

const queries = vi.hoisted(() => ({ getAthleteProfile: vi.fn(), getPlannedSessionById: vi.fn() }));
vi.mock('@sharpit/server/lib/queries', () => queries);

import { strengthSessionApproval, withFittedStrength } from './coach-tools-strength-guard';

const ATHLETE = 'athlete-1';
const session = (exercise: string) => ({
  id: 'ps-1',
  strengthPrescription: { sets: [{ exercise, sets: 3, reps: 10 }] },
});

beforeEach(() => {
  vi.clearAllMocks();
  queries.getPlannedSessionById.mockResolvedValue(null);
  queries.getAthleteProfile.mockResolvedValue({
    equipment: { version: 1, strengthVenue: 'home', owned: ['strength_dumbbells'] },
  });
});

describe('a strength session the coach writes', () => {
  it('goes back to the coach without asking the athlete when it cannot be saved', async () => {
    const approval = strengthSessionApproval(ATHLETE);
    expect(await approval(session('Squat avec barre'))).toBe('not-applicable');
    expect(await withFittedStrength(ATHLETE, session('Squat avec barre'))).toMatchObject({
      refusal: { ok: false, error: expect.stringContaining('barre') },
    });
  });

  it('asks the athlete when it can, and saves the library name', async () => {
    const approval = strengthSessionApproval(ATHLETE);
    expect(await approval(session('Gobelet squat'))).toBe('user-approval');
    expect(await withFittedStrength(ATHLETE, session('Gobelet squat'))).toMatchObject({
      input: { strengthPrescription: { sets: [{ exercise: 'Squat gobelet' }] } },
    });
  });

  it('reads no profile for another sport, still asked for', async () => {
    expect(await strengthSessionApproval(ATHLETE)({ id: 'ps-1' })).toBe('user-approval');
    expect(queries.getAthleteProfile).not.toHaveBeenCalled();
  });
});
