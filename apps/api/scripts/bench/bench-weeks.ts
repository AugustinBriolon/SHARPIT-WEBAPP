/**
 * The replay weeks of the plan benches (ADR-201): the model's recorded weeks, the weeks the
 * athletes trained, and fixtures, each with the Gate context of its day.
 */
import { addDays, format, startOfWeek } from 'date-fns';
import type { ActivityType, PlanPhase, SessionIntensity } from '@prisma/client';
import { normalizeAthletePracticedSports } from '@sharpit/app/lib/practiced-sports/catalog';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';
import type {
  EngineHistoryEntry,
  WeekEngineInput,
} from '@sharpit/server/lib/coach/plan/week-engine/week-engine';

// ── Corpus ────────────────────────────────────────────────────────────────────

export type Corpus = {
  athletes: {
    id: string;
    practicedSports: unknown;
    trainingAvailability: unknown;
    hasThresholds: boolean;
    locale: string | null;
  }[];
  stress: [string, string, number][];
  planned: [
    string,
    string,
    ActivityType,
    SessionIntensity | null,
    boolean,
    number | null,
    number | null,
  ][];
  travel: { a: string; s: string; e: string; c: string; d: string[] }[];
  planWeeks: [string, string, PlanPhase, number][];
  snapshots: {
    a: string;
    d: string;
    decision: Record<string, unknown> | null;
    physicalHealth: Record<string, unknown> | null;
    capacity: string | null;
  }[];
  runs: {
    a: string;
    at: string;
    s: [
      string,
      ActivityType,
      SessionIntensity | null,
      number | null,
      number | null,
      string,
      string | null,
    ][];
    u: [number | null, number | null, number | null, string | null] | null;
  }[];
};

export type Week = {
  id: string;
  cohort: 'run' | 'history' | 'fixture';
  input: WeekEngineInput;
  /** The model's week, as recorded, for the weeks it wrote. */
  recorded?: Corpus['runs'][number];
};

export const day = (date: Date) => format(date, 'yyyy-MM-dd');
const midday = (key: string) => new Date(`${key}T12:00:00.000Z`);
export const localMidnight = (key: string) => new Date(`${key}T00:00:00`);

function contextFor(corpus: Corpus, athleteId: string, start: Date, now: Date): GateContext {
  const athlete = corpus.athletes.find((a) => a.id === athleteId)!;
  const startKey = day(start);
  const [snapshot] = corpus.snapshots
    .filter((s) => s.a === athleteId && s.d < startKey && s.d >= day(addDays(start, -10)))
    .sort((a, b) => b.d.localeCompare(a.d));
  const availability = normalizeTrainingAvailability(athlete.trainingAvailability);
  return {
    ...baseContext(),
    trainingDayId: startKey,
    // No reading in the ten days before: a neutral one, so the Gate neither forbids nor allows
    // more than a confident athlete would get.
    decision: snapshot?.decision
      ? ({ ...decisionState(), ...snapshot.decision } as GateContext['decision'])
      : decisionState(),
    physicalHealth: (snapshot?.physicalHealth ?? null) as GateContext['physicalHealth'],
    fatigueTrainingCapacity: (snapshot?.capacity ?? null) as GateContext['fatigueTrainingCapacity'],
    dailyTrainingStress: corpus.stress
      .filter(([a, d]) => a === athleteId && d < startKey)
      .map(([, d, load]) => ({ date: midday(d), load })),
    existingSessions: [],
    planWeeks: corpus.planWeeks
      .filter(([a]) => a === athleteId)
      .map(([, w, phase, targetLoad]) => ({ weekStart: localMidnight(w), phase, targetLoad })),
    athleteProfile: { hasThresholds: athlete.hasThresholds },
    practicedSports: normalizeAthletePracticedSports(athlete.practicedSports).sports,
    now,
    declaredSessionsPerWeek: availability.targetSessionsPerWeek,
    declaredWeekdays: availability.availableWeekdays,
    declaredWeek: availability,
    restrictions: corpus.travel
      .filter((t) => t.a === athleteId)
      .map((t) => ({
        startDate: t.s,
        endDate: t.e,
        trainingConstraint: t.c as never,
        allowedDisciplines: t.d as never,
      })),
    activityStatus: { status: 'active', untilDate: null },
    medicalClearanceOwed: false,
    strengthBestKg: {},
  };
}

function historyFor(corpus: Corpus, athleteId: string, start: Date): EngineHistoryEntry[] {
  return corpus.planned
    .filter(([a, d]) => a === athleteId && d < day(start))
    .map(([, date, type, intensity, completed]) => ({ date, type, intensity, completed }));
}

function engineInput(corpus: Corpus, athleteId: string, start: Date, now: Date): WeekEngineInput {
  const athlete = corpus.athletes.find((a) => a.id === athleteId)!;
  return {
    start,
    days: 7,
    gate: contextFor(corpus, athleteId, start, now),
    targetLoad: null,
    phase: null,
    races: [],
    history: historyFor(corpus, athleteId, start),
    locale: athlete.locale === 'en' ? 'en' : 'fr',
  };
}

/** The model's real weeks, then every week an athlete trained in the four before it. */
function realWeeks(corpus: Corpus): Week[] {
  const runs = corpus.runs.map((run, i): Week => {
    const start = localMidnight(run.s.map(([d]) => d).sort()[0]);
    return {
      id: `run-${i + 1}`,
      cohort: 'run',
      input: engineInput(corpus, run.a, start, new Date(run.at)),
      recorded: run,
    };
  });
  const lastMonday = startOfWeek(new Date('2026-12-14T12:00:00'), { weekStartsOn: 1 });
  const history: Week[] = [];
  for (const athlete of corpus.athletes) {
    const days = corpus.stress
      .filter(([a]) => a === athlete.id)
      .map(([, d]) => d)
      .sort();
    if (days.length === 0) {
      continue;
    }
    for (
      let monday = startOfWeek(addDays(localMidnight(days[0]), 7), { weekStartsOn: 1 });
      monday <= lastMonday;
      monday = addDays(monday, 7)
    ) {
      const from = day(addDays(monday, -28));
      const trained = days.filter((d) => d >= from && d < day(monday)).length;
      if (trained >= 3) {
        history.push({
          id: `${athlete.id}-${day(monday)}`,
          cohort: 'history',
          input: engineInput(corpus, athlete.id, monday, addDays(monday, 0.25)),
        });
      }
    }
  }
  return [...runs, ...history];
}

/** Situations the corpus is short of: one athlete each, three weeks each. */
function fixtureWeeks(): Week[] {
  const mondays = ['2026-07-20', '2026-09-14', '2026-11-02'].map(localMidnight);
  const stress = (start: Date, load: number, perWeek: number) =>
    Array.from({ length: 42 }, (_, i) => addDays(start, -42 + i))
      .filter((date) => (date.getDay() + 6) % 7 < perWeek)
      .map((date) => ({ date, load }));
  const scenarios: [string, (start: Date) => Partial<GateContext>, Partial<WeekEngineInput>][] = [
    [
      'cold-runner',
      () => ({ practicedSports: ['run'], declaredSessionsPerWeek: 3, declaredWeekdays: [2, 4, 6] }),
      {},
    ],
    [
      'triathlete-build',
      (s) => ({
        dailyTrainingStress: stress(s, 70, 6),
        planWeeks: [{ weekStart: s, phase: 'BUILD', targetLoad: 450 }],
      }),
      {},
    ],
    [
      'trip-no-bike',
      (s) => ({
        dailyTrainingStress: stress(s, 60, 5),
        restrictions: [
          {
            startDate: day(addDays(s, 2)),
            endDate: day(addDays(s, 4)),
            trainingConstraint: 'FULL',
            allowedDisciplines: ['RUN', 'STRENGTH'],
          },
          {
            startDate: day(addDays(s, 6)),
            endDate: day(addDays(s, 6)),
            trainingConstraint: 'NONE',
            allowedDisciplines: [],
          },
        ],
      }),
      {},
    ],
    [
      'injured',
      (s) => ({
        dailyTrainingStress: stress(s, 50, 5),
        activityStatus: { status: 'injured', untilDate: null },
      }),
      {},
    ],
    [
      'sick-until-wed',
      (s) => ({
        dailyTrainingStress: stress(s, 50, 5),
        activityStatus: { status: 'sick', untilDate: day(addDays(s, 2)) },
      }),
      {},
    ],
    [
      'taper-race',
      (s) => ({ dailyTrainingStress: stress(s, 80, 6) }),
      { phase: 'TAPER' as const, races: [] },
    ],
    [
      'structured-week',
      (s) => ({
        dailyTrainingStress: stress(s, 60, 5),
        declaredWeek: {
          version: 1,
          targetSessionsPerWeek: 5,
          availableWeekdays: [1, 2, 3, 5, 6],
          days: { '1': { length: 'short' }, '3': { length: 'short' }, '6': { length: 'long' } },
        },
        declaredWeekdays: [1, 2, 3, 5, 6],
        declaredSessionsPerWeek: 5,
      }),
      {},
    ],
    [
      'tired',
      (s) => ({
        dailyTrainingStress: stress(s, 70, 6),
        decision: decisionState({ overallVerdict: 'TRAIN_EASY' } as never),
        fatigueTrainingCapacity: 'LIGHT_ONLY',
      }),
      {},
    ],
  ];
  return scenarios.flatMap(([name, gate, extra]) =>
    mondays.map((start): Week => ({
      id: `fixture-${name}-${day(start)}`,
      cohort: 'fixture',
      input: {
        start,
        days: 7,
        gate: {
          ...baseContext(),
          decision: decisionState(),
          now: addDays(start, 0.25),
          ...gate(start),
        },
        targetLoad: null,
        phase: null,
        races: name === 'taper-race' ? [day(addDays(start, 6))] : [],
        history: [],
        locale: 'fr',
        ...extra,
      },
    })),
  );
}

export function benchWeeks(corpus: Corpus): Week[] {
  return [...realWeeks(corpus), ...fixtureWeeks()];
}
