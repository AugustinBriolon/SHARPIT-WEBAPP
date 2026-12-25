import { describe, expect, it } from 'vitest';
import {
  formatStepGuide,
  stepGuide,
} from '@sharpit/app/lib/planned-session/endurance/endurance-guide';
import type { AthleteThresholds } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';

const THRESHOLDS: AthleteThresholds = {
  runThresholdPaceSecPerKm: 296,
  swimCssSecPer100m: 104,
  ftpW: 170,
  lthr: 169,
  maxHr: 194,
};
const NONE: AthleteThresholds = {
  runThresholdPaceSecPerKm: null,
  swimCssSecPer100m: null,
  ftpW: null,
  lthr: null,
  maxHr: null,
};
const minutes = (n: number) => ({ type: 'time', seconds: n * 60 }) as const;

describe('stepGuide', () => {
  it('caps a run warm-up at the top of the endurance band', () => {
    expect(stepGuide({ kind: 'warmup', duration: minutes(15) }, 'RUN', THRESHOLDS)).toEqual({
      ceiling: 'max 5:38/km',
      feel: 'RPE 2–4 · monte progressivement',
    });
  });

  it('caps a bike cool-down and a recovery at the top of the recovery band', () => {
    const cooldown = stepGuide({ kind: 'cooldown', duration: minutes(10) }, 'BIKE', THRESHOLDS);
    const recovery = stepGuide({ kind: 'recovery', duration: minutes(2) }, 'BIKE', THRESHOLDS);

    expect(cooldown?.ceiling).toBe('max 98 W');
    expect(recovery?.ceiling).toBe('max 98 W');
  });

  it('reads a swim ceiling per 100 m, at recovery since swim bands hug CSS', () => {
    const guide = stepGuide({ kind: 'warmup', duration: minutes(10) }, 'SWIM', THRESHOLDS);

    expect(guide?.ceiling).toBe('max 1:52/100m');
  });

  it('gives strides a feel and no ceiling, since they are meant to be fast', () => {
    const guide = stepGuide(
      { kind: 'warmup', duration: { type: 'time', seconds: 20 } },
      'RUN',
      THRESHOLDS,
    );

    expect(guide).toEqual({ ceiling: null, feel: 'RPE 7–8 · vite et relâché, jamais à fond' });
  });

  it('keeps the feel when no threshold gives a ceiling', () => {
    const guide = stepGuide({ kind: 'cooldown', duration: minutes(10) }, 'RUN', NONE);

    expect(guide).toEqual({ ceiling: null, feel: 'RPE 1–2 · laisse redescendre le cardio' });
  });

  it('guides neither the work nor a rest', () => {
    expect(stepGuide({ kind: 'interval', duration: minutes(20) }, 'RUN', THRESHOLDS)).toBeNull();
    expect(stepGuide({ kind: 'rest', duration: minutes(1) }, 'SWIM', THRESHOLDS)).toBeNull();
  });
});

describe('formatStepGuide', () => {
  it('says the ceiling is a guide, not a target', () => {
    expect(formatStepGuide({ ceiling: 'max 98 W', feel: 'RPE 1–2 · garde le mouvement' })).toBe(
      'repère max 98 W, au ressenti (RPE 1–2 · garde le mouvement)',
    );
  });
});
