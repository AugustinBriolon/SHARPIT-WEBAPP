import { describe, expect, it } from 'vitest';
import { normalizeCoachEndurancePrescription } from './coach-endurance-prescription';
import type { EndurancePrescription } from './endurance-prescription';
import { WORKOUT_NAME_MAX, workoutNameFromStructure } from './workout-name';

type Authored = Parameters<typeof normalizeCoachEndurancePrescription>[0]['prescription'];

const structure = (prescription: Authored, type = 'RUN'): EndurancePrescription =>
  normalizeCoachEndurancePrescription({ prescription, type })!;

const warm = { steps: [{ kind: 'warmup' as const, minutes: 15 }] };
const cool = { steps: [{ kind: 'cooldown' as const, minutes: 5 }] };

describe('workoutNameFromStructure', () => {
  it('names a continuous tempo by its work, not its warm-up or the sport', () => {
    const run = structure({
      blocks: [warm, { steps: [{ kind: 'interval', minutes: 50, effort: 'TEMPO' }] }, cool],
    });
    expect(workoutNameFromStructure(run, 'TEMPO')).toBe('Tempo 50 min');
  });

  it('names repeats by count and length', () => {
    const run = structure({
      blocks: [
        warm,
        {
          times: 3,
          steps: [
            { kind: 'interval', minutes: 10, effort: 'THRESHOLD' },
            { kind: 'recovery', minutes: 2, effort: 'RECOVERY' },
          ],
        },
        cool,
      ],
    });
    expect(workoutNameFromStructure(run, 'THRESHOLD')).toBe('Seuil 3×10 min');
  });

  it('names distance repeats in metres and kilometres', () => {
    const run = structure({
      blocks: [
        {
          times: 6,
          steps: [
            { kind: 'interval', meters: 400, effort: 'VO2MAX' },
            { kind: 'recovery', minutes: 1.5, effort: 'RECOVERY' },
          ],
        },
        { steps: [{ kind: 'interval', meters: 2000, effort: 'VO2MAX' }] },
      ],
    });
    expect(workoutNameFromStructure(run, 'VO2MAX')).toBe('VO2max 6×400 m + 2 km');
  });

  it('names an easy run whole, and a long one as a long run', () => {
    const easy = structure({
      blocks: [{ steps: [{ kind: 'interval', minutes: 45, effort: 'ENDURANCE' }] }],
    });
    const long = structure({
      blocks: [{ steps: [{ kind: 'interval', minutes: 90, effort: 'ENDURANCE' }] }],
    });
    expect(workoutNameFromStructure(easy, 'ENDURANCE')).toBe('Endurance 45 min');
    expect(workoutNameFromStructure(long, 'ENDURANCE')).toBe('Sortie longue 1h30');
  });

  it('does not name a footing after its strides', () => {
    const run = structure({
      blocks: [
        { steps: [{ kind: 'interval', minutes: 40, effort: 'ENDURANCE' }] },
        {
          times: 6,
          steps: [
            { kind: 'interval', minutes: 0.5, effort: 'VO2MAX' },
            { kind: 'recovery', minutes: 1, effort: 'RECOVERY' },
          ],
        },
      ],
    });
    expect(workoutNameFromStructure(run, 'ENDURANCE')).toBe('Endurance 49 min');
  });

  it('keeps to the first block when the whole would not fit the watch', () => {
    const run = structure({
      blocks: [
        { steps: [{ kind: 'interval', minutes: 20, effort: 'TEMPO' }] },
        {
          times: 4,
          steps: [
            { kind: 'interval', minutes: 5, effort: 'THRESHOLD' },
            { kind: 'recovery', minutes: 1, effort: 'RECOVERY' },
          ],
        },
        {
          times: 6,
          steps: [
            { kind: 'interval', meters: 400, effort: 'VO2MAX' },
            { kind: 'recovery', minutes: 1, effort: 'RECOVERY' },
          ],
        },
      ],
    });
    const name = workoutNameFromStructure(run, 'THRESHOLD')!;
    expect(name).toBe('Tempo 20 min');
    expect(name.length).toBeLessThanOrEqual(WORKOUT_NAME_MAX);
  });

  it('a bike session is named the same way, without « Vélo »', () => {
    const ride = structure(
      { blocks: [{ steps: [{ kind: 'interval', minutes: 75, effort: 'TEMPO' }] }] },
      'BIKE',
    );
    expect(workoutNameFromStructure(ride, 'TEMPO')).toBe('Tempo 1h15');
  });

  it('has no name without structure to read nor intensity', () => {
    const run = structure({ blocks: [warm, cool] });
    expect(workoutNameFromStructure(run, null)).toBeNull();
  });
});
