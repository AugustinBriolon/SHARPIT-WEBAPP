import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import {
  endurancePrescriptionSchema,
  speedWorkOf,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  coachEndurancePrescriptionSchema,
  resolveEnduranceFieldsForPersist,
} from '@sharpit/app/lib/planned-session/endurance/coach-endurance-prescription';
import { workoutNameFromStructure } from '@sharpit/app/lib/planned-session/endurance/workout-name';
import { withPotentiation } from '@sharpit/app/lib/planned-session/endurance/endurance-potentiation';
import { buildGarminWorkoutPayload } from '@sharpit/server/lib/integrations/garmin/garmin-workout-payload';
import type { AthleteThresholds } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { adaptSession } from '@sharpit/server/lib/morning-recalibration/adapt-session';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { COACH_CHECKS } from './coach-audit';
import { enduranceSession, prescriptionMinutes } from './session-library';
import {
  hillSprintSession,
  sprintCount,
  sprintsEarned,
  withStrides,
  type SpeedLog,
} from './sprints';
import { buildWeek, type WeekEngineInput } from './week-engine';
import { drawWeek } from './week-engine.properties.fixtures';

const strides = (count: number): SpeedLog =>
  Array.from({ length: count }, (_, i) => ({
    date: `2026-01-0${i + 1}`,
    kind: 'STRIDES' as const,
  }));
const sprints = (...dates: string[]): SpeedLog =>
  dates.map((date) => ({ date, kind: 'SPRINT' as const }));

const NO_THRESHOLDS = {} as AthleteThresholds;
const RUNS = {
  source: 'recorded' as const,
  perWeek: 3,
  lately: 12,
  longestRecentMin: 90,
  typicalMin: 50,
  usualPaceSecPerKm: 330,
  regular: true,
};

describe('how sprints are earned (ADR-234)', () => {
  it('asks for three stride sessions first, and only of who chose the hills', () => {
    expect(sprintsEarned({ choice: 'hills', done: strides(2) })).toBe(false);
    expect(sprintsEarned({ choice: 'hills', done: strides(3) })).toBe(true);
    expect(sprintsEarned({ choice: 'strides', done: strides(9) })).toBe(false);
  });

  it('adds one or two sprints at a time, up to the level’s cap', () => {
    expect(sprintCount([], 'novice', '2026-02-01')).toBe(0);
    expect(sprintCount(strides(3), 'intermediate', '2026-02-01')).toBe(4);
    expect(sprintCount(sprints('2026-01-25'), 'intermediate', '2026-02-01')).toBe(5);
    const many = sprints('2026-01-01', '2026-01-08', '2026-01-15', '2026-01-22', '2026-01-29');
    expect(sprintCount(many, 'intermediate', '2026-02-01')).toBe(8);
    expect(sprintCount(many, 'elite', '2026-02-01')).toBe(10);
  });

  it('steps back after two weeks away from it', () => {
    const done = sprints('2026-01-01', '2026-01-08', '2026-01-15');
    expect(sprintCount(done, 'advanced', '2026-01-22')).toBe(8);
    expect(sprintCount(done, 'advanced', '2026-02-20')).toBe(6);
  });
});

describe('a hill sprint session', () => {
  const session = hillSprintSession(8, 'fr');
  const stored = resolveEnduranceFieldsForPersist({
    type: 'RUN',
    title: session.title,
    intensity: 'VO2MAX',
    endurancePrescription: coachEndurancePrescriptionSchema.parse(session.prescription),
  });

  it('prepares for 25 minutes, then recovers more than two minutes from eight seconds', () => {
    const { blocks } = session.prescription;
    expect(prescriptionMinutes({ blocks: blocks.slice(0, 3) })).toBeGreaterThanOrEqual(25);
    expect(blocks[3].steps.map((step) => Math.round(step.minutes * 60))).toEqual([8, 135]);
    expect(session.minutes).toBeLessThanOrEqual(60);
  });

  it('is stored with no target, its title and its seconds kept', () => {
    const prescription = endurancePrescriptionSchema.parse(stored.endurancePrescription);
    expect(prescription.focus).toBe('SPRINT');
    expect(speedWorkOf(prescription)).toBe('SPRINT');
    expect(stored.intensity).toBe('VO2MAX');
    expect(stored.title).toBe('Course · Sprints en côte 8 × 8 s');
    expect(stored.description).toContain('8× (8 s sprint + 2 min 15 repos)');
    const steps = prescription.blocks.flatMap((b) => (b.kind === 'step' ? [b.step] : b.steps));
    expect(steps.every((step) => step.target.metric === 'none')).toBe(true);
  });

  it('goes to the watch as it is: timed steps, nothing to hold, no strides added', () => {
    const prescription = stored.endurancePrescription!;
    expect(withPotentiation(prescription, 'VO2MAX')).toBe(prescription);
    expect(workoutNameFromStructure(prescription, 'VO2MAX')).toBe('Sprints 8×8 s');
    const sent = JSON.stringify(
      buildGarminWorkoutPayload({
        workoutName: 'Sprints 8×8 s',
        prescription,
        thresholds: NO_THRESHOLDS,
      }),
    );
    expect(sent).toContain('"durationValue":8');
    expect(sent).not.toContain('"PACE"');
  });
});

describe('a sprint session on a poor morning', () => {
  const { endurancePrescription } = resolveEnduranceFieldsForPersist({
    type: 'RUN',
    intensity: 'VO2MAX',
    endurancePrescription: hillSprintSession(8, 'fr').prescription,
  });
  const session = {
    type: 'RUN' as const,
    intensity: 'VO2MAX' as const,
    durationMin: 54,
    load: 33,
    title: 'Course · Sprints en côte 8 × 8 s',
    description: null,
    endurancePrescription,
  };

  it('is never a shorter set of sprints, always an easy run', () => {
    expect(adaptSession(session, 'TRIM_WORK', NO_THRESHOLDS)).toBeNull();
    const eased = adaptSession(session, 'EASE', NO_THRESHOLDS)!;
    expect(eased.intensity).toBe('ENDURANCE');
    expect(eased.title).toBe('Course · Endurance');
    expect(speedWorkOf(eased.endurancePrescription)).toBeNull();
  });
});

describe('strides at the end of an easy run', () => {
  const easy = enduranceSession('RUN', 45, 'ENDURANCE', { repScale: 1, extraReps: 0 });

  it('keeps the run’s length', () => {
    const week = withStrides(easy, strides(3), 'fr')!;
    expect(prescriptionMinutes(week)).toBeCloseTo(45);
    expect(week.blocks.find((block) => (block.times ?? 1) > 1)?.times).toBe(6);
    expect(withStrides(easy, [], 'fr')!.blocks.some((block) => block.times === 4)).toBe(true);
  });

  it('leaves a short run alone', () => {
    const short = enduranceSession('RUN', 30, 'ENDURANCE', { repScale: 1, extraReps: 0 });
    expect(withStrides(short, strides(3), 'fr')).toBeNull();
  });
});

describe('sprints in a week', () => {
  const asked = (seed: number, done: SpeedLog, choice: 'hills' | 'strides'): WeekEngineInput => {
    const { input } = drawWeek(seed);
    return {
      ...input,
      profile: {
        ...input.profile,
        histories: { ...input.profile?.histories, RUN: RUNS },
        speed: { choice, done },
      },
    };
  };
  const kinds = (input: WeekEngineInput) =>
    buildWeek(input).sessions.map((s) =>
      s.endurancePrescription?.focus === 'SPRINT'
        ? 'SPRINT'
        : s.endurancePrescription?.blocks.some((b) => b.steps.some((step) => step.noTarget))
          ? 'STRIDES'
          : null,
    );
  const seeds = Array.from({ length: 400 }, (_, i) => i + 1);

  it('places sprints only where every rule holds, and passes the coach’s checks', () => {
    const checks = COACH_CHECKS.filter((check) =>
      ['sprint-prepared', 'sprint-spacing', 'quality-dose'].includes(check.id),
    );
    let placed = 0;
    for (const seed of seeds) {
      const input = asked(seed, strides(4), 'hills');
      const week = buildWeek(input);
      const sprint = week.sessions.filter((s) => s.endurancePrescription?.focus === 'SPRINT');
      placed += sprint.length;
      for (const check of checks) {
        expect(check.judge({ input, week, gate: {} as never }), `${check.id}, ${seed}`).not.toBe(
          'fail',
        );
      }
      if (sprint.length > 0) {
        const day = addDays(input.start, sprint[0].dayOffset);
        const soon = input.races.filter((race) => {
          const away = (Date.parse(race) - Date.parse(format(day, 'yyyy-MM-dd'))) / 864e5;
          return away >= 0 && away <= 14;
        });
        expect(soon, `${seed}`).toEqual([]);
        const legs = week.sessions.filter(
          (s) => s.type === 'STRENGTH' && [0, 1].includes(sprint[0].dayOffset - s.dayOffset),
        );
        expect(
          legs.every((s) => /Mobilit/.test(s.title)),
          `${seed}`,
        ).toBe(true);
      }
    }
    expect(placed).toBeGreaterThan(0);
  });

  it('gives a healthy triathlete a hill session most base weeks, every other build week, none near the race', () => {
    const count = (phase: 'BASE' | 'BUILD' | 'PEAK' | 'TAPER') =>
      Array.from({ length: 8 }, (_, i) => {
        const start = addDays(new Date(2026, 8, 7), i * 7);
        const week = buildWeek({
          start,
          days: 7,
          gate: baseContext({
            now: start,
            decision: decisionState({
              overallVerdict: 'TRAIN_HARD',
              confidenceTier: 'HIGH',
            } as never),
            practicedSports: ['run', 'bike', 'swim', 'triathlon', 'strength'],
            declaredSessionsPerWeek: 6,
            dailyTrainingStress: Array.from({ length: 42 }, (_, day) => ({
              date: addDays(start, -day - 1),
              load: 50,
            })),
            planWeeks: [{ weekStart: start, phase, targetLoad: 350 }],
          }),
          targetLoad: null,
          phase: null,
          races: [],
          history: Array.from({ length: 24 }, (_, day) => ({
            date: format(addDays(start, -day - 1), 'yyyy-MM-dd'),
            type: day % 2 ? ('BIKE' as const) : ('RUN' as const),
            intensity: 'ENDURANCE' as const,
            completed: true,
          })),
          locale: 'fr',
          profile: {
            thresholds: { run: true, bike: true, swim: true },
            histories: { RUN: RUNS, BIKE: RUNS, SWIM: RUNS },
            speed: { choice: 'hills', done: strides(4) },
          },
        });
        return week.sessions.filter((s) => s.endurancePrescription?.focus === 'SPRINT').length;
      });
    const total = (weeks: number[]) => weeks.reduce((sum, n) => sum + n, 0);
    expect(total(count('BASE'))).toBeGreaterThanOrEqual(4);
    expect(total(count('BUILD'))).toBeGreaterThanOrEqual(2);
    expect(total(count('BUILD'))).toBeLessThanOrEqual(4);
    expect(total(count('PEAK')) + total(count('TAPER'))).toBe(0);
  });

  it('writes strides until sprints are earned, and nothing unasked', () => {
    const beginners = seeds.flatMap((seed) => kinds(asked(seed, strides(1), 'hills')));
    expect(beginners).not.toContain('SPRINT');
    expect(beginners).toContain('STRIDES');
    const unasked = seeds.flatMap((seed) => {
      const input = asked(seed, strides(4), 'hills');
      return kinds({ ...input, profile: { ...input.profile, speed: null } });
    });
    expect(unasked.every((kind) => kind === null)).toBe(true);
  });

  it('keeps sprints away from a sore leg', () => {
    for (const seed of seeds.slice(0, 150)) {
      const input = asked(seed, strides(4), 'hills');
      const zone = {
        bodyRegion: 'Mollet',
        type: 'PAIN',
        status: 'ACTIVE',
        severity: 4,
        affectsTraining: true,
        side: 'LEFT',
      };
      const sore = { ...input, gate: { ...input.gate, trainingZones: [zone] } };
      expect(kinds(sore), `${seed}`).not.toContain('SPRINT');
    }
  });
});
