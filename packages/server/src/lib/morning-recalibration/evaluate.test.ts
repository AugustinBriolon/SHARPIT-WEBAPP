import { describe, expect, it } from 'vitest';
import type { BodySignal } from '@sharpit/app/lib/decision-memory/types';
import { impliedPrescription } from '@sharpit/app/lib/planned-session/endurance/session-rewrite';
import { evaluateMorningSessionRecalibration } from '@sharpit/server/lib/morning-recalibration/evaluate';

const THRESHOLDS = {
  ftpW: 200,
  lthr: 170,
  maxHr: 190,
  runThresholdPaceSecPerKm: 300,
  swimCssSecPer100m: 100,
};

const signal = (key: BodySignal['key'], status: BodySignal['status'] = 'GOOD'): BodySignal => ({
  key,
  label: key,
  value: '1',
  reference: '1',
  status,
});
const GOOD = [signal('HRV_TREND'), signal('HRV_NIGHT'), signal('SLEEP'), signal('HARD_WORK')];

const ride = {
  id: 'ps-1',
  type: 'BIKE' as const,
  intensity: 'ENDURANCE' as const,
  durationMin: 75,
  load: 45,
  title: 'Vélo · Endurance',
  description: null,
  endurancePrescription: impliedPrescription('BIKE', 75, 'ENDURANCE'),
  completed: false,
  activityId: null,
};
const threshold = {
  ...ride,
  type: 'RUN' as const,
  intensity: 'THRESHOLD' as const,
  durationMin: 60,
  load: 80,
  title: 'Course · Seuil',
  endurancePrescription: impliedPrescription('RUN', 60, 'THRESHOLD'),
};
const gym = {
  ...ride,
  type: 'STRENGTH' as const,
  durationMin: 45,
  load: 20,
  title: 'Force',
  endurancePrescription: null,
  strengthPrescription: {
    version: 1,
    sets: [
      {
        exercise: 'Étirement pectoraux',
        intent: 'MOBILITY',
        sets: 2,
        reps: 0,
        durationSec: 30,
        order: 0,
      },
      { exercise: 'Squat', intent: 'STRENGTH', sets: 3, reps: 10, weightKg: 20, order: 1 },
      { exercise: 'Planche', intent: 'CORE', sets: 3, reps: 0, durationSec: 45, order: 2 },
    ],
  },
};

type Session = Parameters<typeof evaluateMorningSessionRecalibration>[0]['session'];

function evaluate(
  session: Session,
  verdict: string | null,
  over: {
    signals?: BodySignal[];
    tier?: string;
    capacity?: string;
    mayRaise?: boolean;
  } = {},
) {
  return evaluateMorningSessionRecalibration({
    session,
    decision: {
      overallVerdict: verdict,
      confidenceTier: over.tier ?? 'HIGH',
      fatigueTrainingCapacity: over.capacity ?? 'FULL',
    },
    signals: over.signals ?? GOOD,
    thresholds: THRESHOLDS,
    mayRaise: over.mayRaise,
  });
}

describe('evaluateMorningSessionRecalibration — adding work', () => {
  it('writes blocks with their target and a load computed from them', () => {
    const proposal = evaluate(ride, 'TRAIN_HARD')!;
    expect(proposal).toMatchObject({ direction: 'UP', lever: 'ADD_WORK', evidence: GOOD });
    expect(proposal.to).toMatchObject({
      intensity: 'TEMPO',
      durationMin: 75,
      load: 53,
      title: 'Vélo · Tempo',
      summary: '3 × 8 min tempo · charge 45 → 53',
    });
    expect(proposal.to.changes).toEqual([
      { label: 'Blocs', from: 'Aucun', to: '3 × 8 min tempo' },
      { label: 'Cible', from: '115–145 W', to: '161–171 W' },
      { label: 'Charge', from: '45', to: '53', delta: '+18 %' },
    ]);
    const { from, to } = proposal.to.shapes!;
    const area = (steps: typeof from) =>
      steps.reduce((sum, step) => sum + step.seconds * step.cost, 0);
    // The drawing says what the load says: its area grows by the same share.
    expect(Math.round(45 * (area(to) / area(from)))).toBe(53);
    expect(to.filter((step) => step.isWork).map((step) => step.seconds)).toEqual([480, 480, 480]);
    expect(from.some((step) => step.isWork)).toBe(false);
    expect(proposal.to.description).not.toBe(proposal.to.fromDescription);
  });

  it.each([
    ['a signal out of range', { signals: [...GOOD, signal('RESTING_HR', 'HIGH')] }],
    ['no HRV trend to read', { signals: [signal('SLEEP')] }],
    ['a verdict the model is not sure of', { tier: 'LOW' }],
    ['hard work the same day or the next', { mayRaise: false }],
  ])('adds nothing with %s', (_, over) => {
    expect(evaluate(ride, 'TRAIN_HARD', over)).toBeNull();
  });

  it('adds nothing on another verdict, nor to a session already hard', () => {
    expect(evaluate(ride, 'TRAIN_SMART')).toBeNull();
    expect(evaluate(threshold, 'TRAIN_HARD')).toBeNull();
  });

  it('adds nothing to an outing too short to hold blocks', () => {
    const short = {
      ...ride,
      durationMin: 30,
      endurancePrescription: impliedPrescription('BIKE', 30, 'ENDURANCE'),
    };
    expect(evaluate(short, 'TRAIN_HARD')).toBeNull();
  });

  it('gives a strength session one more set at the same load, mobility untouched', () => {
    const proposal = evaluate(gym, 'TRAIN_HARD')!;
    expect(proposal.to.intensity).toBe('ENDURANCE');
    expect(proposal.to.strengthPrescription?.sets.map((set) => set.sets)).toEqual([2, 4, 4]);
    expect(proposal.to.strengthPrescription?.sets[1]?.weightKg).toBe(20);
    expect(proposal.to.summary).toBe('+1 série : Squat, Planche · charge 20 → 27');
  });

  it('has nothing to add to a session of mobility only', () => {
    const mobility = {
      ...gym,
      strengthPrescription: { version: 1, sets: [gym.strengthPrescription.sets[0]] },
    };
    expect(evaluate(mobility, 'TRAIN_HARD')).toBeNull();
  });
});

describe('evaluateMorningSessionRecalibration — easing', () => {
  it('keeps the intensity and trims the work when one signal is back', () => {
    const proposal = evaluate(threshold, 'TRAIN_EASY')!;
    expect(proposal).toMatchObject({ direction: 'DOWN', lever: 'TRIM_WORK' });
    expect(proposal.to).toMatchObject({ intensity: 'THRESHOLD', durationMin: 44 });
    expect(proposal.to.load!).toBeLessThan(80 * 0.7);
  });

  it('takes the work out when HRV has been low for days', () => {
    const signals = [signal('HRV_TREND', 'LOW')];
    expect(evaluate(threshold, 'TRAIN_EASY', { signals })?.to.intensity).toBe('ENDURANCE');
  });

  it('takes the work out of a hard session and a quarter off an easy one on RECOVER', () => {
    expect(evaluate(threshold, 'RECOVER')?.to).toMatchObject({
      intensity: 'ENDURANCE',
      durationMin: 45,
    });
    expect(evaluate(ride, 'CAUTION')?.to).toMatchObject({
      intensity: 'RECOVERY',
      durationMin: 55,
    });
  });

  it('brings a day of rest only to half an hour of recovery', () => {
    expect(evaluate(threshold, 'TRAIN_SMART', { capacity: 'REST_ONLY' })).toMatchObject({
      lever: 'REST',
      to: { intensity: 'RECOVERY', durationMin: 30 },
    });
  });

  it('cuts sets and loads of a strength session', () => {
    const proposal = evaluate(gym, 'RECOVER')!;
    expect(proposal.to.strengthPrescription?.sets.map((set) => set.sets)).toEqual([2, 2, 2]);
    expect(proposal.to.strengthPrescription?.sets[1]?.weightKg).toBe(18);
    expect(proposal.to.changes).toContainEqual({
      label: 'Séries',
      from: '6',
      to: '4',
      delta: '−33 %',
    });
  });

  it('eases the words of a strength session that has no sets', () => {
    const prose = {
      ...gym,
      strengthPrescription: null,
      description: '1. Mobilité. 2. Exercices lestés modérés.',
    };
    expect(evaluate(prose, 'RECOVER')?.to.description).toMatch(/version allégée/i);
  });

  it('leaves an easy outing alone on an easy day, and a recovery on any', () => {
    expect(evaluate(ride, 'TRAIN_EASY')).toBeNull();
    expect(evaluate({ ...ride, intensity: 'RECOVERY' }, 'RECOVER')).toBeNull();
  });
});

describe('evaluateMorningSessionRecalibration — silence', () => {
  it('says nothing without a verdict, of a done session or of a race', () => {
    expect(evaluate(threshold, null)).toBeNull();
    expect(evaluate(threshold, 'RECOVER', { tier: 'INSUFFICIENT' })).toBeNull();
    expect(evaluate({ ...threshold, completed: true }, 'RECOVER')).toBeNull();
    expect(evaluate({ ...threshold, intensity: 'RACE' }, 'RECOVER')).toBeNull();
    expect(evaluate(null, 'RECOVER')).toBeNull();
  });
});
