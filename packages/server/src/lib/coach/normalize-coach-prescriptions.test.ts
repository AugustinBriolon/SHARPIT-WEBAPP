import { describe, expect, it } from 'vitest';
import { normalizeCoachPrescriptions } from './normalize-coach-prescriptions';

describe('normalizeCoachPrescriptions', () => {
  it('rounds floats and sets invented strength enums to null', () => {
    const out = normalizeCoachPrescriptions({
      type: 'STRENGTH',
      strengthPrescription: {
        sets: [
          { exercise: 'Squat', intent: 'POWERISH', pattern: 'SQUATISH', sets: 3.4, reps: 8.6 },
        ],
      },
    });
    const [set] = (out.strengthPrescription as { sets: Record<string, unknown>[] }).sets;
    expect(set).toMatchObject({ exercise: 'Squat', intent: null, pattern: null, sets: 3, reps: 9 });
  });

  it('drops a swim stroke it does not know, and keeps the step', () => {
    const out = normalizeCoachPrescriptions({
      type: 'SWIM',
      endurancePrescription: {
        blocks: [
          { steps: [{ kind: 'interval', minutes: 10, effort: 'ENDURANCE', stroke: 'doggy' }] },
        ],
      },
    });
    const {
      blocks: [
        {
          steps: [step],
        },
      ],
    } = out.endurancePrescription as { blocks: { steps: Record<string, unknown>[] }[] };
    expect(step.kind).toBe('interval');
    expect(step.stroke).toBeUndefined();
  });
});
