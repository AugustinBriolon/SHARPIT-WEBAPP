import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import type { TrainingAvailability } from '@sharpit/app/lib/training-availability/types';
import type { RaceDemands } from '@sharpit/app/lib/training/periodization/race-demands';
import {
  buildWeek,
  type EngineWeek,
  type WeekEngineInput,
} from '@sharpit/server/lib/coach/plan/week-engine/week-engine';

/**
 * Where the athlete's settings lead (ADR-226): the season's heaviest week, built by the engine
 * itself with the days, slots and sessions they declared, against what the race asks. When it falls
 * short, the smallest change of settings that closes the gap is looked for the same way. Pure.
 */

export type WeekReach = { hours: number; longRideMin: number; longRunMin: number };
export type ReachLever = {
  /** Weekend day (`Date#getDay`) to open to a long ride; null: no day to change. */
  openWeekday: 0 | 6 | null;
  /** Sessions a week to declare; null: no count to change. */
  sessionsPerWeek: number | null;
  reach: WeekReach;
};
export type SeasonReach = {
  needs: WeekReach;
  now: WeekReach;
  /** No change of settings would bring the race's heaviest week closer. */
  enough: boolean;
  lever: ReachLever | null;
};

/** Under this share of what the race asks, a figure falls short. */
const ENOUGH_SHARE = 0.85;
const DAY_MS = 86_400_000;
const LOAD_PER_HOUR = 55;
const SESSION_COUNTS = [5, 6, 7, 8] as const;
const WEEKEND = [6, 0] as const;

function measured(week: EngineWeek): WeekReach {
  const longest = (type: string) =>
    Math.max(0, ...week.sessions.filter((s) => s.type === type).map((s) => s.durationMin));
  const minutes = week.sessions.reduce((sum, session) => sum + session.durationMin, 0);
  return {
    hours: Math.round((minutes / 60) * 10) / 10,
    longRideMin: longest('BIKE'),
    longRunMin: longest('RUN'),
  };
}

/** The share of each need met, the weakest first: 1 when every one is. */
function coverage(reach: WeekReach, needs: WeekReach): number {
  const shares = (['hours', 'longRideMin', 'longRunMin'] as const)
    .filter((key) => needs[key] > 0)
    .map((key) => Math.min(1, reach[key] / needs[key]));
  return Math.min(1, ...shares);
}

/** The athlete's week as it would be at the season's peak: fit, rested, nothing in the way. */
function peakInput(
  input: WeekEngineInput,
  peakLoad: number,
  week: TrainingAvailability | undefined,
  sessionsPerWeek: number | null,
): WeekEngineInput {
  const gate: GateContext = {
    ...input.gate,
    now: new Date(input.start.getTime() - DAY_MS),
    decision: null,
    physicalHealth: null,
    trainingZones: [],
    fatigueTrainingCapacity: null,
    existingSessions: [],
    restrictions: [],
    activityStatus: undefined,
    busyBlocks: null,
    publicHolidays: [],
    // Six weeks at the peak's own load: the level and the ceilings the season will have built.
    dailyTrainingStress: Array.from({ length: 42 }, (_, i) => ({
      date: new Date(input.start.getTime() - (i + 1) * DAY_MS),
      load: peakLoad / 7,
    })),
    planWeeks: [{ weekStart: input.start, phase: 'PEAK', targetLoad: peakLoad }],
    declaredSessionsPerWeek: sessionsPerWeek,
    declaredWeek: week,
  };
  return {
    ...input,
    days: 7,
    gate,
    targetLoad: null,
    phase: 'PEAK',
    races: [],
    stepRaces: [],
    profile: { ...input.profile, focus: null, histories: {} },
  };
}

function withOpenDay(
  week: TrainingAvailability | undefined,
  weekday: 0 | 6,
): TrainingAvailability | undefined {
  return week && { ...week, days: { ...week.days, [`${weekday}`]: { length: 'long' } } };
}

/** `input`: a week the engine would build now, whose settings are read. */
export function seasonReach(
  input: WeekEngineInput,
  demands: RaceDemands,
  sessionsKept: number,
): SeasonReach {
  const needs: WeekReach = {
    hours: demands.peakWeeklyHours,
    longRideMin: (demands.longRideHours ?? 0) * 60,
    longRunMin: (demands.longRunHours ?? 0) * 60,
  };
  const peakLoad = Math.round(demands.peakWeeklyHours * LOAD_PER_HOUR);
  const { declaredWeek } = input.gate;
  const declared = input.gate.declaredSessionsPerWeek ?? null;
  // Unsaid, the season adds sessions as it climbs: two over the rhythm kept is what it can hope.
  const count = declared ?? Math.min(7, sessionsKept + 2);
  const build = (week: TrainingAvailability | undefined, sessions: number) =>
    measured(buildWeek(peakInput(input, peakLoad, week, sessions)));

  const now = build(declaredWeek, count);
  if (coverage(now, needs) >= ENOUGH_SHARE) {
    return { needs, now, enough: true, lever: null };
  }

  const days: (0 | 6 | null)[] = declaredWeek ? [null, ...WEEKEND] : [null];
  const counts = [count, ...SESSION_COUNTS.filter((sessions) => sessions > count)];
  const options = days.flatMap((openWeekday) =>
    counts
      .filter((sessions) => openWeekday !== null || sessions !== count)
      .map((sessions) => ({
        openWeekday,
        sessionsPerWeek: sessions === count ? null : sessions,
        changes: Number(openWeekday !== null) + Number(sessions !== count),
        added: sessions - count,
        reach: build(
          openWeekday === null ? declaredWeek : withOpenDay(declaredWeek, openWeekday),
          sessions,
        ),
      })),
  );
  const best = options.reduce(
    (top, option) => Math.max(top, coverage(option.reach, needs)),
    coverage(now, needs),
  );
  const wanted = Math.min(ENOUGH_SHARE, best);
  // The fewest changes that do it, then the fewest sessions added.
  const [lever] = options
    .filter((option) => coverage(option.reach, needs) >= wanted - 0.001)
    .sort((a, b) => a.changes - b.changes || a.added - b.added);
  const helps = lever && coverage(lever.reach, needs) > coverage(now, needs) + 0.05;
  return {
    needs,
    now,
    enough: !helps,
    lever: helps
      ? {
          openWeekday: lever.openWeekday,
          sessionsPerWeek: lever.sessionsPerWeek,
          reach: lever.reach,
        }
      : null,
  };
}
