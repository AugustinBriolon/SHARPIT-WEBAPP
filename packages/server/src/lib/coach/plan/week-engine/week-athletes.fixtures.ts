import { addDays, format } from 'date-fns';
import type { ActivityType, SessionIntensity } from '@prisma/client';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import type { TrainingAvailability } from '@sharpit/app/lib/training-availability/types';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import type { WeekEngineInput } from './week-engine';

/**
 * Athletes who hold together (ADR-239). `drawWeek` draws inputs at random to break the engine; these
 * have a life: a level, a season, working days with their slots, trips, and habits. The habits are
 * the truth the engine never sees — it only has the twelve weeks they produced — so what a week is
 * worth to the athlete is measured on what they would really do of it.
 */
export type LifeLikeAthlete = {
  input: WeekEngineInput;
  /** Chance of doing a session on each weekday, 0 for Sunday: hidden from the engine. */
  truth: readonly number[];
};

function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
    chance: (p: number) => next() < p,
  };
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const KINDS = [
  {
    practiced: ['run', 'strength'],
    sports: ['RUN'],
    discipline: 'RUN',
    runM: [10000, 21097, 42195],
  },
  {
    practiced: ['run', 'bike', 'swim', 'triathlon', 'strength'],
    sports: ['RUN', 'BIKE', 'SWIM'],
    discipline: 'TRIATHLON',
    runM: [10000, 21097, 42195],
  },
  { practiced: ['bike', 'strength'], sports: ['BIKE'], discipline: 'BIKE', runM: [null] },
  { practiced: ['run', 'bike'], sports: ['RUN', 'BIKE'], discipline: 'DUATHLON', runM: [10000] },
] as const;
const BIKE_FOR_RUN: Record<number, number> = { 10000: 40000, 21097: 90000, 42195: 180000 };

export function drawAthlete(seed: number): LifeLikeAthlete {
  const r = random(seed);
  const kind = r.pick(KINDS);
  // A Monday: the week an athlete asks for.
  const start = addDays(new Date(2026, 0, 5), r.int(0, 50) * 7);
  const now = addDays(start, r.pick([-1, 0]));
  const key = (offset: number) => format(addDays(start, offset), 'yyyy-MM-dd');
  const perWeek = r.int(3, 7);
  const load = perWeek * r.int(38, 72);
  const truth = Array.from({ length: 7 }, () => 0.35 + 0.6 * r.next());
  const history: {
    date: string;
    type: ActivityType;
    intensity: SessionIntensity;
    completed: boolean;
  }[] = [];
  const stress: { date: Date; load: number }[] = [];
  for (let back = 84; back >= 1; back -= 1) {
    const date = addDays(start, -back);
    const isPlanned = r.chance(perWeek / 7);
    const completed = isPlanned && r.chance(truth[date.getDay()]);
    if (isPlanned) {
      const isLift = kind.practiced.includes('strength' as never) && r.chance(0.18);
      history.push({
        date: key(-back),
        type: (isLift ? 'STRENGTH' : r.pick(kind.sports)) as ActivityType,
        intensity: r.pick(['ENDURANCE', 'ENDURANCE', 'TEMPO', 'THRESHOLD'] as SessionIntensity[]),
        completed,
      });
    }
    stress.push({
      date,
      load: completed ? Math.round((load / perWeek) * (0.6 + 0.8 * r.next())) : 0,
    });
  }
  const done = stress.slice(-28).reduce((sum, day) => sum + (day.load ?? 0), 0) / 4;
  const days: TrainingAvailability['days'] = {};
  for (const weekday of [0, 1, 2, 3, 4, 5, 6] as const) {
    const isWeekend = weekday === 0 || weekday === 6;
    if (isWeekend ? r.chance(0.3) : r.chance(0.7)) {
      const noon = { start: '12:00', end: clock(12 * 60 + r.pick([60, 90, 120])) };
      const evening = { start: '18:00', end: clock(18 * 60 + r.pick([75, 90, 120])) };
      const morning = { start: '08:00', end: clock(8 * 60 + r.pick([120, 180, 240])) };
      days[`${weekday}`] = {
        slots: isWeekend ? [morning] : r.pick([[noon], [evening], [noon, evening]]),
        ...(r.chance(0.35)
          ? { length: isWeekend ? ('long' as const) : r.pick(['short', 'long'] as const) }
          : {}),
      };
    }
  }
  const from = r.int(-1, 5);
  const trip = r.chance(0.3)
    ? [
        {
          startDate: key(from),
          endDate: key(from + r.int(1, 3)),
          trainingConstraint: 'FULL' as const,
          allowedDisciplines: ['RUN', 'STRENGTH', 'MOBILITY'] as never,
        },
      ]
    : [];
  const toRace = r.int(40, 260);
  const runM = r.pick(kind.runM);
  const target = Math.round(done * (0.95 + 0.6 * r.next()));
  return {
    truth,
    input: {
      start,
      days: 7,
      gate: {
        ...baseContext(),
        now,
        trainingDayId: format(now, 'yyyy-MM-dd'),
        decision: decisionState(),
        practicedSports: [...kind.practiced] as never,
        dailyTrainingStress: stress,
        existingSessions: [],
        planWeeks: r.chance(0.8)
          ? [
              {
                weekStart: start,
                phase: toRace > 112 ? 'BASE' : toRace > 42 ? 'BUILD' : 'PEAK',
                targetLoad: target,
              },
            ]
          : [],
        declaredSessionsPerWeek: r.chance(0.25) ? perWeek : null,
        declaredWeekdays: [],
        declaredWeek: {
          version: 1,
          targetSessionsPerWeek: null,
          availableWeekdays: [],
          earliestStart: '07:00',
          latestEnd: '21:00',
          days,
        },
        restrictions: trip,
        activityStatus: { status: 'active', untilDate: null },
      },
      targetLoad: null,
      phase: null,
      races: [],
      history,
      locale: 'fr',
      profile: {
        birthDate: `${r.int(1965, 2004)}-06-15`,
        strengthVenue: r.pick(['gym', 'home', 'bodyweight'] as const),
        thresholds: { run: true, bike: true, swim: true },
        goal: {
          date: key(toRace),
          discipline: kind.discipline,
          runM,
          bikeM: runM && kind.sports.includes('BIKE' as never) ? BIKE_FOR_RUN[runM] : 90000,
        },
      },
    },
  };
}
