import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import type { PlanPhase } from '@prisma/client';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import {
  CONTINUOUS_MINUTES,
  normalizeTrainingBackground,
  PRACTICE_SPANS,
  type PracticeSpan,
  type TrainingBackground,
} from '@sharpit/app/lib/training-background/types';
import { readPreferences } from './week-preferences';
import {
  declaredLevel,
  irregularSessionCount,
  readSportHistory,
  recordedHistories,
  runWalkBout,
  sessionMax,
  sportHistories,
  type ActivityLogEntry,
  type SportHistories,
  type SportHistory,
} from './sport-history';
import type { EnduranceType } from './session-library';
import { buildWeek, type EngineWeek, type WeekEngineInput } from './week-engine';

const START = new Date(2026, 6, 20); // Monday
const startKey = format(START, 'yyyy-MM-dd');
const dateAgo = (days: number) => format(addDays(START, -days), 'yyyy-MM-dd');
const HARD = new Set(['TEMPO', 'THRESHOLD', 'VO2MAX']);
const ENDURANCE = new Set(['RUN', 'BIKE', 'SWIM']);

type Options = {
  sports?: string[];
  declared?: number | null;
  phase?: PlanPhase | null;
  /** Recorded runs; none, the week reads only what was said. */
  runs?: readonly ActivityLogEntry[];
  background?: TrainingBackground | null;
  read?: boolean;
};

/** A phone-only athlete: no heart rate, so each run's load is its minutes (1 TSS/min, ADR-174). */
function athleteInput(options: Options = {}): WeekEngineInput {
  const runs = options.runs ?? [];
  const gate: GateContext = baseContext({
    decision: decisionState(),
    athleteProfile: { hasThresholds: false },
    practicedSports: (options.sports ?? ['run']) as GateContext['practicedSports'],
    declaredSessionsPerWeek: options.declared ?? null,
    dailyTrainingStress: runs.map((run) => ({
      date: new Date(`${run.date}T00:00:00`),
      load: Math.round(run.minutes),
    })),
  });
  const recorded: SportHistories = {};
  const history = readSportHistory(runs, startKey);
  if (history) {
    recorded.RUN = history;
  }
  const background = options.background ?? null;
  return {
    start: START,
    days: 7,
    gate,
    targetLoad: null,
    phase: options.phase ?? null,
    races: [],
    history: [],
    locale: 'fr',
    profile:
      options.read === false ? {} : { histories: sportHistories(recorded, background), background },
  };
}

function rejected(week: EngineWeek, context: GateContext): number {
  const result = evaluatePlan(
    { ...context, planWindow: { start: START, days: 7 } },
    week.sessions.map((s) => ({
      sessionId: null,
      action: 'ADD' as const,
      date: format(addDays(START, s.dayOffset), 'yyyy-MM-dd'),
      startTime: null,
      type: s.type,
      intensity: s.intensity,
      durationMin: s.durationMin,
      load: s.load,
      title: s.title,
      strengthPrescription: s.strengthPrescription ?? null,
      endurancePrescription: s.endurancePrescription ?? null,
      rationale: s.rationale,
    })),
  );
  return result.sessions.filter((s) => s.status === 'REJECTED').length;
}

/** The longest stretch of running a session holds without a walk (a run-walk's bout). */
function longestRunningStep(week: EngineWeek): number {
  return Math.max(
    0,
    ...week.sessions
      .filter((s) => s.type === 'RUN')
      .flatMap((s) => s.endurancePrescription?.blocks ?? [])
      .flatMap((block) => block.steps)
      .filter((step) => step.kind === 'interval')
      .map((step) => step.minutes),
  );
}

/**
 * The runner who opened ADR-217: phone only, signed up through Strava, four sessions declared,
 * six runs in twelve weeks at about 6:30/km, none in the last four: the load the Gate reads is
 * zero, so the week was the cold start's, sixty a session for the four declared.
 */
const IRREGULAR: ActivityLogEntry[] = [
  { date: dateAgo(80), minutes: 32, paceSecPerKm: 395 },
  { date: dateAgo(66), minutes: 28, paceSecPerKm: 400 },
  { date: dateAgo(59), minutes: 41, paceSecPerKm: 392 },
  { date: dateAgo(45), minutes: 30, paceSecPerKm: 388 },
  { date: dateAgo(38), minutes: 35, paceSecPerKm: 390 },
  { date: dateAgo(33), minutes: 33, paceSecPerKm: 386 },
];

const said = (
  span: PracticeSpan,
  sessionsPerWeek: number,
  continuousMin: number,
  sports: ('run' | 'bike' | 'swim')[] = ['run'],
): TrainingBackground => ({
  version: 1,
  sports: Object.fromEntries(
    sports.map((sport) => [sport, { span, sessionsPerWeek, continuousMin }]),
  ),
});

describe('readSportHistory', () => {
  it('reads frequency, longest recent session, usual length and pace', () => {
    const history = readSportHistory(IRREGULAR, startKey)!;
    expect(history.perWeek).toBe(0.5);
    expect(history.longestRecentMin).toBe(null);
    expect(history.typicalMin).toBe(32.5);
    expect(history.usualPaceSecPerKm).toBe(391);
    expect(history.regular).toBe(false);
  });

  it('is null with nothing in twelve weeks, and ignores sessions on or after the start', () => {
    expect(
      readSportHistory([{ date: dateAgo(90), minutes: 40, paceSecPerKm: null }], startKey),
    ).toBe(null);
    expect(readSportHistory([{ date: startKey, minutes: 40, paceSecPerKm: null }], startKey)).toBe(
      null,
    );
  });

  it('calls someone who trains most days of every week regular', () => {
    const log = Array.from({ length: 36 }, (_, i) => ({
      date: dateAgo(1 + i * 2),
      minutes: 45,
      paceSecPerKm: 330,
    }));
    expect(readSportHistory(log, startKey)!.regular).toBe(true);
  });
});

describe('a rhythm kept across sports (ADR-226)', () => {
  /** Three outings a week, none of a sport twice in one: 12 in four weeks, 4 of each. */
  const triathlete = (skip: (ago: number) => boolean = () => false) =>
    Array.from({ length: 12 }, (_, week) =>
      (['RUN', 'BIKE', 'SWIM'] as const).map((type, i) => ({ type, ago: week * 7 + 2 + i * 2 })),
    )
      .flat()
      .filter(({ ago }) => !skip(ago))
      .map(({ type, ago }) => ({ type, date: dateAgo(ago), minutes: 50, paceSecPerKm: null }));

  it('does not read a triathlete as a beginner in each sport', () => {
    const histories = recordedHistories(triathlete(), startKey);
    expect(histories.RUN?.regular && histories.BIKE?.regular && histories.SWIM?.regular).toBe(true);
    // Alone, one outing a week is no rhythm: the rule still holds for a single sport.
    expect(
      readSportHistory(
        triathlete().filter((entry) => entry.type === 'RUN'),
        startKey,
      )?.regular,
    ).toBe(false);
  });

  it('keeps a sport barely touched lately easy', () => {
    const log = triathlete().filter((e) => e.type !== 'RUN' || e.date < dateAgo(20));
    expect(recordedHistories(log, startKey).RUN?.regular).toBe(false);
    expect(recordedHistories(log, startKey).BIKE?.regular).toBe(true);
  });

  it('waits two weeks after a trip, not a month', () => {
    const justBack = recordedHistories(
      triathlete((ago) => ago <= 14),
      startKey,
    );
    expect(justBack.BIKE?.regular).toBe(false);
    const twoWeeksOn = recordedHistories(
      triathlete((ago) => ago > 14 && ago <= 21),
      startKey,
    );
    expect(twoWeeksOn.BIKE?.regular).toBe(true);
  });
});

describe('the caps a history sets', () => {
  const base: SportHistory = {
    source: 'recorded',
    perWeek: 1,
    longestRecentMin: 40,
    typicalMin: 35,
    usualPaceSecPerKm: null,
    regular: false,
  };

  it('caps a session a tenth over the longest of 30 days, at the usual length after a gap', () => {
    expect(sessionMax('RUN', base)).toBe(45); // 44, written by five minutes: the smallest step up
    expect(sessionMax('BIKE', { ...base, longestRecentMin: 60 })).toBe(65);
    expect(sessionMax('SWIM', { ...base, longestRecentMin: null })).toBe(35);
    expect(irregularSessionCount([{ ...base, perWeek: 0.5 }])).toBe(2);
    expect(
      irregularSessionCount([
        { ...base, perWeek: 1.25 },
        { ...base, perWeek: 1 },
      ]),
    ).toBe(4);
  });

  it('gives a runner who cannot run twenty minutes a run-walk of thirty, in bouts of half', () => {
    expect(runWalkBout({ ...base, longestRecentMin: 0 })).toBe(1);
    expect(runWalkBout({ ...base, longestRecentMin: 10 })).toBe(5);
    expect(runWalkBout({ ...base, longestRecentMin: 20 })).toBe(null);
    expect(sessionMax('RUN', { ...base, longestRecentMin: 5 })).toBe(30);
    // A rider or a swimmer who holds little still gets twenty minutes: no walk to mix in.
    expect(sessionMax('BIKE', { ...base, longestRecentMin: 5 })).toBe(20);
  });

  it('reads a level from behaviour, never elite, novice for anyone starting', () => {
    expect(declaredLevel(null)).toBe(null);
    expect(declaredLevel(said('never', 0, 0))).toBe('novice');
    expect(declaredLevel(said('under_1_year', 3, 45))).toBe('novice');
    expect(declaredLevel(said('1_3_years', 3, 45))).toBe('intermediate');
    expect(declaredLevel(said('over_3_years', 5, 120))).toBe('advanced');
    expect(declaredLevel(said('over_3_years', 7, 180))).toBe('advanced');
  });

  it('reads back only what it can read from the stored column', () => {
    expect(normalizeTrainingBackground(null)).toBe(null);
    expect(normalizeTrainingBackground({ sports: { run: { span: 'x' } } })).toBe(null);
    expect(
      normalizeTrainingBackground({
        version: 1,
        sports: { run: { span: 'never', sessionsPerWeek: 12, continuousMin: -3 }, golf: {} },
      }),
    ).toEqual({
      version: 1,
      sports: { run: { span: 'never', sessionsPerWeek: 7, continuousMin: 0 } },
    });
  });

  it('prefers what was recorded over what was said, sport by sport', () => {
    const recorded = { RUN: { ...base, source: 'recorded' as const } };
    const histories = sportHistories(recorded, said('never', 0, 0, ['run', 'bike']));
    expect(histories.RUN?.source).toBe('recorded');
    expect(histories.BIKE?.source).toBe('declared');
    expect(histories.SWIM).toBeUndefined();
  });
});

describe('a week built from the athlete’s own runs (ADR-217)', () => {
  it('gives the irregular phone runner a week she has already run, at her pace', () => {
    const before = buildWeek(athleteInput({ runs: IRREGULAR, declared: 4, read: false }));
    const after = buildWeek(athleteInput({ runs: IRREGULAR, declared: 4 }));
    const runs = (week: EngineWeek) => week.sessions.filter((s) => s.type === 'RUN');

    // Before: four sessions, three runs of 40 to 60 min, one of them a 55 min tempo.
    expect(before.sessions.length).toBe(4);
    expect(runs(before).map((s) => s.durationMin)).toEqual([55, 40, 60]);
    expect(before.sessions.some((s) => HARD.has(s.intensity))).toBe(true);

    // After: two easy runs of her usual length, at her pace.
    expect(runs(after).length).toBe(2);
    expect(runs(after).map((s) => s.durationMin)).toEqual([20, 30]);
    expect(after.sessions.some((s) => HARD.has(s.intensity))).toBe(false);
    expect(runs(after).every((s) => s.rationale.includes('6:30/km'))).toBe(true);
  });

  it('leaves the week of an athlete with nothing recorded nor said as it was', () => {
    const bare = buildWeek({
      ...athleteInput({ runs: IRREGULAR, declared: 4 }),
      profile: undefined,
    });
    expect(buildWeek(athleteInput({ runs: IRREGULAR, declared: 4, read: false }))).toEqual(bare);
  });
});

describe('a first week from what the athlete says (ADR-218)', () => {
  it('starts someone who has never run on a run-walk, not a tempo and an hour', () => {
    const before = buildWeek(athleteInput({ declared: 3 }));
    const after = buildWeek(athleteInput({ declared: 3, background: said('never', 0, 0) }));

    expect(before.sessions.map((s) => `${s.intensity} ${s.durationMin}`)).toEqual([
      'TEMPO 50',
      'ENDURANCE 40',
      'ENDURANCE 60',
    ]);
    expect(after.sessions).toHaveLength(2);
    expect(after.sessions.every((s) => s.type === 'RUN' && s.durationMin <= 30)).toBe(true);
    expect(after.sessions.every((s) => s.title.startsWith('Course · Marche-course'))).toBe(true);
    expect(after.sessions.some((s) => HARD.has(s.intensity))).toBe(false);
    expect(longestRunningStep(after)).toBe(1);
  });

  it('gives a runner of three years who runs four times a week a real week', () => {
    const week = buildWeek(athleteInput({ declared: 4, background: said('over_3_years', 4, 75) }));
    expect(week.sessions.some((s) => HARD.has(s.intensity))).toBe(true);
    expect(Math.max(...week.sessions.map((s) => s.durationMin))).toBeLessThanOrEqual(80);
  });
});

/** A run every `every` days back to twelve weeks, the last `ago` days before; every third is long. */
function logOf(every: number, minutes: number, ago: number): ActivityLogEntry[] {
  const log: ActivityLogEntry[] = [];
  for (let day = ago, i = 0; day <= 84; day += every, i += 1) {
    log.push({
      date: dateAgo(Math.round(day)),
      minutes: i % 3 === 0 ? Math.round(minutes * 1.3) : minutes,
      paceSecPerKm: 360,
    });
  }
  return log;
}

/** The invariants every week holds, whatever the athlete (ADR-217, ADR-218). */
function brokenInvariants(input: WeekEngineInput, name: string): string[] {
  const week = buildWeek(input);
  const prefs = readPreferences(input);
  const { histories } = prefs;
  const broken: string[] = [];
  for (const s of week.sessions.filter((session) => ENDURANCE.has(session.type))) {
    const type = s.type as EnduranceType;
    const history = histories[type];
    if (history && s.durationMin > sessionMax(type, history)) {
      broken.push(`${name}: a ${s.durationMin} min ${type} over ${sessionMax(type, history)}`);
    }
    if (history && !history.regular && HARD.has(s.intensity)) {
      broken.push(`${name}: intensity in ${type} without a rhythm`);
    }
  }
  if (prefs.sessionCount !== null && week.sessions.length > prefs.sessionCount) {
    broken.push(`${name}: ${week.sessions.length} sessions over ${prefs.sessionCount}`);
  }
  if (prefs.runWalkBout !== null && longestRunningStep(week) > prefs.runWalkBout) {
    broken.push(
      `${name}: a run of ${longestRunningStep(week)} min for a ${prefs.runWalkBout} min bout`,
    );
  }
  const refused = rejected(week, input.gate);
  if (refused > 0) {
    broken.push(`${name}: ${refused} rejected by the Gate`);
  }
  return broken;
}

describe('every athlete in the matrix', () => {
  /** 2,100 recorded runners: a run every 28 days to six a week, 20–90 min, last 1–60 days ago. */
  it('holds for every recorded runner', () => {
    const cases = [28, 14, 7, 3.5, 2.33, 1.75, 1.17].flatMap((every) =>
      [20, 30, 45, 60, 90].flatMap((minutes) =>
        [1, 10, 35, 60].flatMap((ago) =>
          [null, 3, 4, 5, 6].flatMap((declared) =>
            ([null, 'BASE', 'BUILD'] as const).map((phase) => ({
              name: JSON.stringify({ every, minutes, ago, declared, phase }),
              input: athleteInput({ runs: logOf(every, minutes, ago), declared, phase }),
            })),
          ),
        ),
      ),
    );
    expect(cases).toHaveLength(2100);
    expect(cases.flatMap(({ input, name }) => brokenInvariants(input, name))).toEqual([]);
  });

  /**
   * 4,500 declared athletes: six sport profiles × every practice span × five weekly rhythms × every
   * continuous length × three asked rhythms.
   */
  it('holds for every declared athlete, of every sport and level', () => {
    const profiles: { sports: string[]; said: ('run' | 'bike' | 'swim')[] }[] = [
      { sports: ['run'], said: ['run'] },
      { sports: ['bike'], said: ['bike'] },
      { sports: ['swim'], said: ['swim'] },
      { sports: ['run', 'bike', 'swim', 'triathlon'], said: ['run', 'bike', 'swim'] },
      { sports: ['run', 'strength'], said: ['run'] },
      { sports: ['bike', 'swim'], said: ['bike', 'swim'] },
    ];
    const cases = profiles.flatMap((profile) =>
      PRACTICE_SPANS.flatMap((span) =>
        [0, 1, 2, 3, 5].flatMap((perWeek) =>
          CONTINUOUS_MINUTES.flatMap((minutes) =>
            [null, 3, 5].map((declared) => ({
              name: JSON.stringify({ sports: profile.sports, span, perWeek, minutes, declared }),
              input: athleteInput({
                sports: profile.sports,
                declared,
                background: said(span, perWeek, minutes, profile.said),
              }),
            })),
          ),
        ),
      ),
    );
    expect(cases).toHaveLength(4500);
    expect(cases.flatMap(({ input, name }) => brokenInvariants(input, name))).toEqual([]);
  });
});
