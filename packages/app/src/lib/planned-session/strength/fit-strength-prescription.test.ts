import { describe, expect, it } from 'vitest';
import type { StrengthGear } from '@sharpit/app/lib/exercises/library';
import { fitStrengthPrescription } from './fit-strength-prescription';
import {
  coachStrengthPrescriptionSchema,
  strengthPrescriptionSchema,
} from './strength-prescription';

/** Dumbbells, bands, rings and a pull-up bar: no barbell, no bench. */
const HOME: StrengthGear = {
  gym: false,
  owned: ['strength_dumbbells', 'strength_bands', 'strength_rings', 'strength_pullup_bar'],
};
const set = (exercise: string, change = {}) => ({ exercise, sets: 3, reps: 10, ...change });
const fit = (names: string[], gear: StrengthGear | null = HOME) =>
  fitStrengthPrescription({ sets: names.map((name) => set(name)) }, gear);

describe('fitStrengthPrescription', () => {
  it('refuses what the coach wrote on 31 December 2026, and says what to write', () => {
    const result = fit([
      'Squat avec haltère (Gobelet) aux haltères',
      'Développé épaules avec haltères avec haltères fly',
      'Gainage planche (Plank) classique',
    ]);
    expect(result).toMatchObject({
      error: expect.stringMatching(/n'existe pas.*Squat gobelet.*haltères fly.*Planche/s),
    });
  });

  it('refuses gear the athlete does not have', () => {
    for (const name of ['Squat avec barre', 'Développé couché avec haltères', 'Leg curl']) {
      expect(fit([name]), name).toMatchObject({ error: expect.stringContaining("n'a pas") });
    }
  });

  it('refuses a dumbbell heavier than the heaviest one at home', () => {
    const at = (weightKg: number, atGym = false) =>
      fitStrengthPrescription(
        { sets: [set('Squat gobelet', { weightKg })], atGym },
        { ...HOME, maxDumbbellKg: 21 },
      );
    expect(at(24)).toMatchObject({ error: expect.stringContaining('21 kg') });
    expect(at(21)).toHaveProperty('prescription');
    expect(at(24, true)).toHaveProperty('prescription');
  });

  it('gives each exercise its one name, its picture and what it works', () => {
    const result = fitStrengthPrescription(
      {
        sets: [
          set('Soulevé de terre jambes tendues avec haltères', {
            pattern: 'HINGE_UNILATERAL',
            weightKg: 21,
          }),
        ],
      },
      HOME,
    );
    expect(result).toEqual({
      prescription: {
        sets: [
          expect.objectContaining({
            exercise: 'Soulevé de terre roumain avec haltères',
            exerciseCatalogId: '1459',
            pattern: 'HINGE',
            weightKg: 21,
          }),
        ],
      },
    });
  });

  it('gives a length to a hold written without one', () => {
    expect(fitStrengthPrescription({ sets: [set('Planche', { reps: 0 })] }, HOME)).toMatchObject({
      prescription: { sets: [{ reps: 0, durationSec: 30 }] },
    });
  });

  it('reads a pattern written as the word « null » as none', () => {
    const raw = { sets: [set('Cercles de hanche', { intent: 'MOBILITY', pattern: 'null' })] };
    expect(coachStrengthPrescriptionSchema.parse(raw).sets[0]?.pattern).toBeNull();
  });

  it('opens the gym for a session the athlete says is done there', () => {
    const sets = [set('Squat avec barre')];
    expect(fitStrengthPrescription({ sets, atGym: true }, HOME)).toHaveProperty('prescription');
  });

  it('refuses no gear to an athlete who never said theirs', () => {
    expect(fit(['Squat avec barre'], null)).toHaveProperty('prescription');
  });

  it("keeps a programme's exercise, and one the athlete had already picked", () => {
    expect(fit(['Glissement du nerf sciatique'])).toHaveProperty('prescription');
    const kept = strengthPrescriptionSchema.parse({
      version: 1,
      sets: [{ ...set('Dumbbell pullover'), exerciseCatalogId: '0375', order: 0 }],
    });
    expect(fitStrengthPrescription({ sets: [set('Dumbbell pullover')] }, HOME, kept)).toMatchObject(
      { prescription: { sets: [{ exerciseCatalogId: '0375' }] } },
    );
    expect(fit(['Dumbbell pullover'])).toHaveProperty('error');
  });
});
