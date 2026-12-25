import { describe, expect, it } from 'vitest';
import type { AthleteThresholds } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import {
  previewEnduranceSteps,
  previewStepSets,
  type EndurancePreviewStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-preview';

function step(key: string, group: string, repeat = 1): EndurancePreviewStep {
  return {
    key,
    kind: 'interval',
    kindLabel: 'Bloc',
    group,
    repeat,
    durationLabel: '3 min',
    seconds: 180,
    targetLabel: null,
    guide: null,
    strokeLabel: null,
    notes: null,
  };
}

describe('previewEnduranceSteps', () => {
  it('names a sprint and a stride for what they are, in seconds (ADR-234)', () => {
    const read = (focus?: 'SPRINT') =>
      previewEnduranceSteps(
        {
          version: 1,
          sport: 'RUN',
          ...(focus ? { focus } : {}),
          blocks: [
            {
              kind: 'repeat',
              iterations: 4,
              steps: [
                {
                  kind: 'interval',
                  duration: { type: 'time', seconds: 8 },
                  target: { metric: 'none' },
                },
              ],
            },
          ],
        },
        {} as AthleteThresholds,
      )[0];
    expect(read('SPRINT')).toMatchObject({
      kindLabel: 'Sprint',
      durationLabel: '8 s',
      targetLabel: null,
    });
    expect(read().kindLabel).toBe('Ligne droite');
  });
});

describe('previewStepSets', () => {
  it('keeps a block and its recovery together, repeated as one set', () => {
    const sets = previewStepSets([
      step('0-0', '0'),
      step('1-0', '1', 5),
      step('1-1', '1', 5),
      step('2-0', '2'),
    ]);

    expect(sets.map((set) => [set.repeat, set.steps.length])).toEqual([
      [1, 1],
      [5, 2],
      [1, 1],
    ]);
  });

  it('keeps two repeated blocks apart when they come from different groups', () => {
    const sets = previewStepSets([step('0-0', '0', 3), step('1-0', '1', 3)]);

    expect(sets).toHaveLength(2);
  });
});
