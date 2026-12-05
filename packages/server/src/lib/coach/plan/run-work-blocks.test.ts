import { describe, expect, it } from 'vitest';
import type { SessionAnalysis } from '@sharpit/app/lib/validators/coach';
import type { EndurancePrescription } from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import { applyRunPaceGuard } from './run-pace-guard';
import {
  describeRunWork,
  runPaceGap,
  runWorkTarget,
  summarizeRunWork,
  type RunWorkTarget,
} from './run-work-blocks';

const THRESHOLDS = {
  runThresholdPaceSecPerKm: 296,
  swimCssSecPer100m: null,
  ftpW: null,
  lthr: null,
  maxHr: null,
};

const TEMPO_RUN: EndurancePrescription = {
  sport: 'RUN',
  version: 1,
  blocks: [
    {
      kind: 'step',
      step: {
        kind: 'warmup',
        target: { metric: 'none' },
        duration: { type: 'time', seconds: 900 },
      },
    },
    {
      kind: 'step',
      step: {
        kind: 'interval',
        target: { metric: 'pace', pctMin: 87.5, pctMax: 92.5 },
        duration: { type: 'time', seconds: 3000 },
      },
    },
    {
      kind: 'step',
      step: {
        kind: 'cooldown',
        target: { metric: 'none' },
        duration: { type: 'time', seconds: 300 },
      },
    },
  ],
} as EndurancePrescription;

/** A 1 Hz run built from [minutes, sec/km] segments. */
function run(segments: Array<[number, number]>) {
  const time: number[] = [];
  const distance: number[] = [];
  let meters = 0;
  for (const [minutes, pace] of segments) {
    for (let s = 0; s < minutes * 60; s++) {
      time.push(time.length);
      distance.push(meters);
      meters += 1000 / pace;
    }
  }
  return { time, distance };
}

const BAND: RunWorkTarget = {
  band: { fastSecPerKm: 320, slowSecPerKm: 338 },
  plannedWorkSec: 3000,
  intervals: false,
};

const MODEL_EASIER: SessionAnalysis = {
  complianceScore: 55,
  verdict: 'EASIER',
  summary: 'Séance réalisée en endurance fondamentale au lieu de l’intensité tempo prévue.',
  remarks: ["L'allure moyenne de 5:55/km est plus lente que ta cible."],
  recommendation: 'x',
} as SessionAnalysis;

describe('runWorkTarget', () => {
  it('resolves the work step band the watch shows, and the planned work time', () => {
    const target = runWorkTarget(TEMPO_RUN, THRESHOLDS);
    expect(target?.plannedWorkSec).toBe(3000);
    expect(target?.intervals).toBe(false);
    expect(target!.band.fastSecPerKm).toBeLessThan(target!.band.slowSecPerKm);
    expect(target!.band.slowSecPerKm).toBeGreaterThan(296);
  });

  it('reads warm-up strides as a continuous session, guided repeats as intervals', () => {
    const strides = {
      kind: 'repeat',
      iterations: 2,
      steps: [
        { kind: 'warmup', target: { metric: 'none' }, duration: { type: 'time', seconds: 20 } },
        { kind: 'recovery', target: { metric: 'none' }, duration: { type: 'time', seconds: 40 } },
      ],
    };
    const withStrides = { ...TEMPO_RUN, blocks: [strides, ...TEMPO_RUN.blocks] };
    expect(runWorkTarget(withStrides as EndurancePrescription, THRESHOLDS)?.intervals).toBe(false);

    const repeats = {
      ...TEMPO_RUN,
      blocks: [
        {
          kind: 'repeat',
          iterations: 3,
          steps: [
            {
              ...(TEMPO_RUN.blocks[1]!.kind === 'step' && TEMPO_RUN.blocks[1]!.step),
              duration: { type: 'time', seconds: 600 },
            },
            {
              kind: 'recovery',
              target: { metric: 'none' },
              duration: { type: 'time', seconds: 120 },
            },
          ],
        },
      ],
    };
    expect(runWorkTarget(repeats as EndurancePrescription, THRESHOLDS)?.intervals).toBe(true);
  });

  it('has no target without a run threshold', () => {
    expect(runWorkTarget(TEMPO_RUN, { ...THRESHOLDS, runThresholdPaceSecPerKm: null })).toBeNull();
  });
});

describe('summarizeRunWork', () => {
  it('measures the work apart from a slow warm-up the whole-session average hides', () => {
    const { time, distance } = run([
      [15, 420],
      [35, 328],
      [4, 380],
    ]);
    const whole = (time.at(-1)! / distance.at(-1)!) * 1000;
    expect(whole).toBeGreaterThan(338); // the average alone reads off target

    const work = summarizeRunWork({ time, distance, target: BAND })!;
    expect(work.workPaceSecPerKm).toBeGreaterThanOrEqual(326);
    expect(work.workPaceSecPerKm).toBeLessThanOrEqual(332);
    expect(work.workSec / 60).toBeGreaterThan(33);
    expect(work.workSec / 60).toBeLessThan(37);
    expect(work.leadInSec / 60).toBeGreaterThan(13);
    expect(runPaceGap(work)).toBe(0);
  });

  it('keeps a short slowdown inside one continuous block', () => {
    const { time, distance } = run([
      [15, 420],
      [16, 328],
      [2, 375],
      [17, 328],
      [4, 380],
    ]);
    const work = summarizeRunWork({ time, distance, target: BAND })!;
    expect(work.blocks).toHaveLength(1);
    expect(work.slowerSec).toBeGreaterThan(60);
  });

  it('finds no work when the whole run stayed easy', () => {
    const { time, distance } = run([[50, 400]]);
    const work = summarizeRunWork({ time, distance, target: BAND })!;
    expect(work.blocks).toHaveLength(0);
    expect(runPaceGap(work)).toBeNull();
    expect(describeRunWork(work)).toContain("l'allure cible n'a pas été tenue");
  });
});

describe('applyRunPaceGuard', () => {
  const durations = { plannedDurationMin: 70, actualDurationSec: 3219 };

  it('turns an intensity verdict into a duration one when the work held the band', () => {
    const { time, distance } = run([
      [15, 420],
      [35, 328],
      [4, 380],
    ]);
    const work = summarizeRunWork({ time, distance, target: BAND });
    const guarded = applyRunPaceGuard(MODEL_EASIER, work, durations);
    expect(guarded.verdict).toBe('SHORTER');
    expect(guarded.summary).toContain('Allure cible tenue');
    expect(guarded.remarks[0]).toContain('échauffement exclu');
    expect(guarded.complianceScore).toBeGreaterThan(MODEL_EASIER.complianceScore);
  });

  it('leaves the model alone when the work really was slower than the band', () => {
    const { time, distance } = run([
      [15, 420],
      [35, 350],
      [4, 380],
    ]);
    const work = summarizeRunWork({ time, distance, target: BAND });
    expect(applyRunPaceGuard(MODEL_EASIER, work, durations)).toEqual(MODEL_EASIER);
  });
});
