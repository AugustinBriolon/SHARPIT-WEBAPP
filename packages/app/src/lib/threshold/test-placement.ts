/**
 * Where a test owed goes in the plan (ADR-237): in place of a hard session of its sport, on a day
 * the athlete comes to rested, away from races, trips and pains. The result is a proposal: nothing
 * is written until the athlete says yes.
 *
 * Pure: no I/O, no React.
 */

import type { ThresholdTestSport } from './threshold-tests';

/** Why the test is worth it now. */
export type TestReason = 'missing' | 'estimated' | 'stale';

export type PlacementSession = {
  id: string;
  /** yyyy-MM-dd */
  date: string;
  type: string;
  title: string | null;
  intensity: string | null;
  durationMin: number | null;
  /** Done, or linked to a recording. */
  done: boolean;
  /** Part of a brick, already on the watch, or a test itself: left alone. */
  fixed: boolean;
  isTest: boolean;
};

export type PlacementInput = {
  /** yyyy-MM-dd */
  today: string;
  /** The sports owed a test, the most useful first. */
  owed: readonly { sport: ThresholdTestSport; reason: TestReason }[];
  /** From a week behind to the end of the horizon. */
  sessions: readonly PlacementSession[];
  /** yyyy-MM-dd of every race. */
  races: readonly string[];
  /** The plan's weeks: Monday, phase, and whether the week is a light one. */
  weeks: readonly { start: string; phase: string; isDeload: boolean }[];
  /** Outings of the sport over the last four weeks. */
  recentOutings: Partial<Record<ThresholdTestSport, number>>;
  /** The sports a declared pain or injury loads. */
  painful: ReadonlySet<ThresholdTestSport>;
  /** Whether a trip, a constraint or a status forbids a hard session of this sport that day. */
  isClosed: (sport: ThresholdTestSport, date: string) => boolean;
};

export type TestPlacement = {
  sport: ThresholdTestSport;
  reason: TestReason;
  date: string;
  replaces: { sessionId: string; title: string | null };
};

/** Two weeks: what the athlete can see coming, and what the plan already holds. */
export const PLACEMENT_HORIZON_DAYS = 14;
/** A maximal effort needs a couple of weeks before a race to be absorbed, and a week after one. */
const DAYS_BEFORE_RACE = 14;
const DAYS_AFTER_RACE = 7;
/** One maximal test a week at most. */
const DAYS_BETWEEN_TESTS = 7;
/** Someone who trains the sport less than weekly measures the day, not the level. */
const MIN_RECENT_OUTINGS = 4;
const LONG_MIN = 90;
const HARD = new Set(['TEMPO', 'THRESHOLD', 'VO2MAX', 'RACE']);
const CLOSED_PHASES = new Set(['TAPER', 'RACE']);
const DAY_MS = 86_400_000;

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00.000Z`) / DAY_MS);
const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);

function weekOf(weeks: PlacementInput['weeks'], date: string) {
  return weeks.find(({ start }) => {
    const days = daysBetween(start, date);
    return days >= 0 && days < 7;
  });
}

function isNearRace(races: readonly string[], date: string): boolean {
  return races.some((race) => {
    const days = daysBetween(date, race);
    return days >= 0 ? days <= DAYS_BEFORE_RACE : -days <= DAYS_AFTER_RACE;
  });
}

/** The legs are fresh: nothing hard nor long the day before, nothing hard beside it. */
function isRested(input: PlacementInput, session: PlacementSession): boolean {
  return input.sessions.every((other) => {
    if (other.id === session.id) {
      return true;
    }
    const days = daysBetween(other.date, session.date);
    const isHard = HARD.has(other.intensity ?? '');
    if (days === 0) {
      return !isHard && other.type !== 'STRENGTH';
    }
    return days !== 1 || (!isHard && (other.durationMin ?? 0) < LONG_MIN);
  });
}

function canHoldTest(
  input: PlacementInput,
  sport: ThresholdTestSport,
  session: PlacementSession,
): boolean {
  const ahead = daysBetween(input.today, session.date);
  const phase = weekOf(input.weeks, session.date)?.phase;
  return (
    ahead >= 1 &&
    ahead <= PLACEMENT_HORIZON_DAYS &&
    session.type === sport &&
    HARD.has(session.intensity ?? '') &&
    !session.done &&
    !session.fixed &&
    !(phase && CLOSED_PHASES.has(phase)) &&
    !isNearRace(input.races, session.date) &&
    !input.isClosed(sport, session.date) &&
    !input.sessions.some(
      (other) =>
        other.isTest && Math.abs(daysBetween(other.date, session.date)) < DAYS_BETWEEN_TESTS,
    ) &&
    isRested(input, session)
  );
}

/** A light week, or the first days after one: the level shows without the fatigue. */
function isFreshWeek(input: PlacementInput, date: string): boolean {
  const week = weekOf(input.weeks, date);
  const before = weekOf(input.weeks, shifted(date, -7));
  return Boolean(week?.isDeload || before?.isDeload);
}

function shifted(date: string, days: number): string {
  return new Date((dayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);
}

/** The one test to propose now, or null: no sport owed one has a good day in the next two weeks. */
export function placeThresholdTest(input: PlacementInput): TestPlacement | null {
  for (const { sport, reason } of input.owed) {
    if (input.painful.has(sport) || (input.recentOutings[sport] ?? 0) < MIN_RECENT_OUTINGS) {
      continue;
    }
    const [best] = input.sessions
      .filter((session) => canHoldTest(input, sport, session))
      .sort(
        (a, b) =>
          Number(isFreshWeek(input, b.date)) - Number(isFreshWeek(input, a.date)) ||
          a.date.localeCompare(b.date),
      );
    if (best) {
      return {
        sport,
        reason,
        date: best.date,
        replaces: { sessionId: best.id, title: best.title },
      };
    }
  }
  return null;
}

/** Why each sport is owed its test, the one that teaches most first. */
export function reasonFor(state: { hasValue: boolean; source: string | null }): TestReason {
  if (!state.hasValue) {
    return 'missing';
  }
  return state.source === 'test' ? 'stale' : 'estimated';
}

const REASON_ORDER: readonly TestReason[] = ['missing', 'estimated', 'stale'];

export function byUse<T extends { reason: TestReason }>(owed: readonly T[]): T[] {
  return [...owed].sort((a, b) => REASON_ORDER.indexOf(a.reason) - REASON_ORDER.indexOf(b.reason));
}
