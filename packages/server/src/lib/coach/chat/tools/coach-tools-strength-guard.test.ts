import { beforeEach, describe, expect, it, vi } from 'vitest';

const queries = vi.hoisted(() => ({ getAthleteProfile: vi.fn(), getPlannedSessionById: vi.fn() }));
vi.mock('@sharpit/server/lib/queries', () => queries);

import {
  refineStrengthInput,
  saysGym,
  strengthSessionApproval,
  withFittedStrength,
} from './coach-tools-strength-guard';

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

  it('is shown as it will be saved, without what the model wrote around a name', async () => {
    expect(await refineStrengthInput(ATHLETE, false)(session('Pompe piquée漫'))).toMatchObject({
      strengthPrescription: { sets: [{ exercise: 'Pompe piquée' }] },
    });
  });

  it('opens the gym only when the athlete said they are there', async () => {
    const barbell = session('Squat avec barre');
    const asked = {
      ...barbell,
      strengthPrescription: { ...barbell.strengthPrescription, atGym: true },
    };
    const approval = strengthSessionApproval(ATHLETE);
    expect(await approval(await refineStrengthInput(ATHLETE, false)(asked))).toBe('not-applicable');
    expect(await approval(await refineStrengthInput(ATHLETE, true)(asked))).toBe('user-approval');
    const said = (role: 'user' | 'assistant', text: string) => ({
      role,
      parts: [{ type: 'text' as const, text }],
    });
    expect(saysGym([said('user', 'Ce soir je vais à la salle')])).toBe(true);
    expect(saysGym([said('user', 'Ajoute du squat'), said('assistant', 'En salle ?')])).toBe(false);
  });

  it('reads no profile for another sport, still asked for', async () => {
    expect(await strengthSessionApproval(ATHLETE)({ id: 'ps-1' })).toBe('user-approval');
    expect(queries.getAthleteProfile).not.toHaveBeenCalled();
  });
});
