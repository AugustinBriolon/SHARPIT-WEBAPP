import type {
  PracticeSpan,
  SportBackground,
  TrainingBackground,
} from '@sharpit/app/lib/training-background/types';
import type { AthleteLevel } from './coach-knowledge';
import type { EnduranceType } from './session-library';

/**
 * What the athlete does in each endurance sport (ADR-217, ADR-218): how often, how long, how fast.
 * Read from the activities themselves — minutes and metres, which a phone records as well as a
 * watch — and, for a sport nothing recorded, from what the athlete said in the onboarding. One
 * shape for both, so the week answers a declared beginner as it answers a recorded one.
 *
 * Pure: the queries that feed it live in `engine-plan.ts`.
 */

export type ActivityLogEntry = {
  /** yyyy-MM-dd */
  date: string;
  minutes: number;
  paceSecPerKm: number | null;
};

export type SportHistory = {
  source: 'recorded' | 'declared';
  /** Sessions a week over the last four weeks or over the twelve, the higher: a trip hides none. */
  perWeek: number;
  /** Sessions recorded in the last four weeks; absent, declared. */
  lately?: number;
  /** The longest of the last 30 days — or, declared, the longest held today; null when none. */
  longestRecentMin: number | null;
  /** The usual session: the median of twelve weeks, or the declared longest. */
  typicalMin: number;
  /** The pace the athlete runs at when nothing is asked, in s/km (recorded runs only). */
  usualPaceSecPerKm: number | null;
  /**
   * A rhythm to build on: every week of the last four and most of the twelve — in this sport, or
   * across all of them for a sport kept up lately (ADR-225) — or said so.
   */
  regular: boolean;
  /** Days since the first session of the twelve weeks (recorded only). */
  sinceDays?: number;
  /**
   * What the athlete holds without stopping when it is under twenty minutes: said at the start, and
   * grown since. A recording says how long an outing lasted, not that it was run in one go.
   */
  heldMin?: number | null;
};

export type SportHistories = Partial<Record<EnduranceType, SportHistory>>;

export const HISTORY_DAYS = 84;
/** No session longer than the longest of the last 30 days by more than this (Frandsen et al., 2025). */
export const SPIKE_RATIO = 1.1;
/** The shortest session the engine writes: what one session must hold to count. */
export const MIN_SESSION_MIN = 20;
/** A run-walk session's whole length, warm-up and cool-down walks included (ADR-218). */
export const RUN_WALK_MIN = 30;
/** A swim by bouts, its rests at the wall included (ADR-251). */
export const SWIM_BOUTS_MIN = 25;
const RECENT_DAYS = 30;
/** Shorter than this, an activity is a warm-up or a walk to the start, not a session. */
const COUNTED_MIN = 8;

/** Sessions of a sport in four weeks for it to share the rhythm the athlete keeps across sports. */
const KEPT_UP_SESSIONS = 3;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** One sport's recorded sessions before `start` (yyyy-MM-dd); null with none in twelve weeks. */
export function readSportHistory(
  log: readonly ActivityLogEntry[],
  start: string,
): SportHistory | null {
  const today = dayNumber(start);
  const sessions = log
    .filter((entry) => entry.minutes >= COUNTED_MIN)
    .map((entry) => ({ ...entry, ago: today - dayNumber(entry.date) }))
    .filter((entry) => entry.ago > 0 && entry.ago <= HISTORY_DAYS);
  if (sessions.length === 0) {
    return null;
  }
  const weeks = new Set(sessions.map((entry) => Math.floor((entry.ago - 1) / 7)));
  const lastFour = sessions.filter((entry) => entry.ago <= 28);
  const recent = sessions.filter((entry) => entry.ago <= RECENT_DAYS);
  return {
    source: 'recorded',
    perWeek: Math.max(lastFour.length / 4, sessions.length / 12),
    lately: lastFour.length,
    sinceDays: Math.max(...sessions.map((entry) => entry.ago)),
    longestRecentMin: recent.length > 0 ? Math.max(...recent.map((entry) => entry.minutes)) : null,
    typicalMin: median(sessions.map((entry) => entry.minutes)) ?? 0,
    usualPaceSecPerKm: median(
      sessions.flatMap((entry) =>
        entry.paceSecPerKm && entry.paceSecPerKm > 0 ? [entry.paceSecPerKm] : [],
      ),
    ),
    regular:
      [0, 1, 2, 3].every((week) => weeks.has(week)) && weeks.size >= 8 && lastFour.length >= 8,
  };
}

/**
 * Whether the athlete trains with a rhythm, all endurance sports together: most of the last
 * twelve weeks, the last two among them, and two sessions a week over the last four. Two weeks,
 * not four: a trip of a fortnight does not make a beginner for a month (ADR-226).
 */
function keepsARhythm(log: readonly ActivityLogEntry[], start: string): boolean {
  const today = dayNumber(start);
  const ago = log
    .filter((entry) => entry.minutes >= COUNTED_MIN)
    .map((entry) => today - dayNumber(entry.date))
    .filter((days) => days > 0 && days <= HISTORY_DAYS);
  const weeks = new Set(ago.map((days) => Math.floor((days - 1) / 7)));
  const lately = ago.filter((days) => days <= 28).length;
  return weeks.has(0) && weeks.has(1) && weeks.size >= 8 && lately >= 8;
}

/**
 * Each sport's recorded history, its rhythm read across all of them (ADR-225): a triathlete who
 * trains four times a week in three sports is no beginner in any they keep up, though none
 * reaches two a week alone. A sport barely touched in four weeks still starts easy.
 */
export function recordedHistories(
  log: readonly (ActivityLogEntry & { type: string })[],
  start: string,
): SportHistories {
  const endurance = log.filter((entry) => entry.type in SPORT_OF);
  const together = keepsARhythm(endurance, start);
  const histories: SportHistories = {};
  for (const type of ['RUN', 'BIKE', 'SWIM'] as const) {
    const history = readSportHistory(
      endurance.filter((entry) => entry.type === type),
      start,
    );
    if (history) {
      const keptUp = (history.lately ?? 0) >= KEPT_UP_SESSIONS;
      histories[type] = { ...history, regular: history.regular || (together && keptUp) };
    }
  }
  return histories;
}

const PRACTISED: ReadonlySet<PracticeSpan> = new Set(['under_1_year', '1_3_years', 'over_3_years']);

/**
 * What the athlete said, read as a history: the longest they can hold today stands for the
 * longest of the month, and a rhythm is two sessions a week of a practice that is not new.
 */
export function declaredHistory(said: SportBackground): SportHistory {
  return {
    source: 'declared',
    perWeek: said.sessionsPerWeek,
    longestRecentMin: said.continuousMin,
    typicalMin: said.continuousMin,
    usualPaceSecPerKm: null,
    regular:
      PRACTISED.has(said.span) &&
      said.sessionsPerWeek >= 2 &&
      said.continuousMin >= MIN_SESSION_MIN,
  };
}

const SPORT_OF: Record<EnduranceType, keyof TrainingBackground['sports']> = {
  RUN: 'run',
  BIKE: 'bike',
  SWIM: 'swim',
};

const FOUR_WEEKS = 28;
/** Minutes without stopping a beginner gains in a week of practice: a judgement, on the slow side. */
const HELD_GROWTH = 3;

/**
 * A sport recorded for less than four weeks, beside what the athlete said of it (ADR-251). The first
 * outing used to replace their word: one ride recorded read as a ride a month, and the second
 * week of a beginner who had done everything was half the first. The word gives way a week at a time.
 */
function blended(recorded: SportHistory, said: SportHistory): SportHistory {
  const weeks = Math.ceil((recorded.sinceDays ?? HISTORY_DAYS) / 7);
  const held = (said.longestRecentMin ?? 0) + HELD_GROWTH * weeks;
  const heldMin =
    (said.longestRecentMin ?? 0) < MIN_SESSION_MIN && held < MIN_SESSION_MIN ? held : null;
  if (weeks >= 4) {
    return { ...recorded, heldMin };
  }
  const known = ((recorded.lately ?? 0) / weeks) * (weeks / 4) + said.perWeek * (1 - weeks / 4);
  return {
    ...recorded,
    heldMin,
    perWeek: Math.max(recorded.perWeek, known),
    longestRecentMin: Math.max(recorded.longestRecentMin ?? 0, said.longestRecentMin ?? 0),
    regular: recorded.regular || said.regular,
  };
}

/** Each sport's history: recorded where something was recorded, else what the athlete said. */
export function sportHistories(
  recorded: SportHistories,
  said: TrainingBackground | null,
): SportHistories {
  const histories: SportHistories = {};
  for (const type of ['RUN', 'BIKE', 'SWIM'] as const) {
    const declared = said?.sports[SPORT_OF[type]];
    const word = declared ? declaredHistory(declared) : null;
    const read = recorded[type];
    const history = read && word ? blended(read, word) : (read ?? word);
    if (history) {
      histories[type] = history;
    }
  }
  return histories;
}

const floor5 = (minutes: number) => Math.floor(minutes / 5) * 5;

/**
 * The longest session of the sport the week may hold. A session more than a tenth longer than the
 * longest of the last 30 days is where running injuries rise (Frandsen et al., Br J Sports Med
 * 2025, 5,205 runners); the same step bounds a ride and a swim. With no session in 30 days the
 * athlete is coming back and starts at their usual length. A runner who cannot yet run twenty
 * minutes gets a run-walk of thirty.
 */
export function sessionMax(type: EnduranceType, history: SportHistory): number {
  if (type === 'RUN' && runWalkBout(history) !== null) {
    return RUN_WALK_MIN;
  }
  if (type === 'SWIM' && swimBout(history) !== null) {
    return SWIM_BOUTS_MIN;
  }
  const reference = history.longestRecentMin ?? history.typicalMin;
  const ratio = history.longestRecentMin === null ? 1 : SPIKE_RATIO;
  // Sessions are written by five minutes: a tenth of a short one rounds to nothing, and an
  // outing under fifty minutes could never grow (ADR-226). Five minutes is its smallest step.
  const step = ratio > 1 ? floor5(reference) + 5 : 0;
  return Math.max(MIN_SESSION_MIN, floor5(reference * ratio), step);
}

/**
 * A run-walk's running bout, in minutes, for a runner who cannot yet hold twenty minutes: half of
 * what they hold, one minute for someone starting, five at most (the Couch-to-5K progression
 * opens on sixty seconds). Null when they can run twenty minutes or more.
 */
export function runWalkBout(history: SportHistory): number | null {
  const held = heldBy(history);
  if (held >= MIN_SESSION_MIN) {
    return null;
  }
  return Math.max(1, Math.min(5, Math.floor(held / 2)));
}

const heldBy = (history: SportHistory) =>
  history.heldMin ?? history.longestRecentMin ?? history.typicalMin;

/**
 * A swimmer's bout, in minutes, who cannot yet swim twenty without stopping (ADR-251): a minute is
 * a length or two for someone starting, three at most. Swimming on past one's breath only trains
 * swimming badly. Null when they can.
 */
export function swimBout(history: SportHistory): number | null {
  const held = heldBy(history);
  return held >= MIN_SESSION_MIN ? null : Math.max(1, Math.min(3, Math.floor(held / 5)));
}

/**
 * Sessions the week may hold for an athlete without a rhythm in any of their sports: one more
 * than they keep across them, two at least. Frequency comes before length, length before intensity.
 */
export function irregularSessionCount(histories: readonly SportHistory[]): number {
  const kept = histories.reduce((sum, history) => sum + history.perWeek, 0);
  return Math.max(2, Math.ceil(kept) + 1);
}

/**
 * The level the athlete's own words put them at, for a week with no recorded load (ADR-218):
 * novice until a practice of a year or more with two sessions a week of half an hour; advanced
 * for over three years at four a week and an hour and a half held. Elite is only ever measured.
 */
export function declaredLevel(said: TrainingBackground | null): AthleteLevel | null {
  const levels = Object.values(said?.sports ?? {}).map((sport): AthleteLevel => {
    if (sport.span === 'over_3_years' && sport.sessionsPerWeek >= 4 && sport.continuousMin >= 90) {
      return 'advanced';
    }
    const practised = sport.span === '1_3_years' || sport.span === 'over_3_years';
    return practised && sport.sessionsPerWeek >= 2 && sport.continuousMin >= 30
      ? 'intermediate'
      : 'novice';
  });
  if (levels.length === 0) {
    return null;
  }
  const order: AthleteLevel[] = ['novice', 'intermediate', 'advanced', 'elite'];
  return order[Math.max(...levels.map((level) => order.indexOf(level)))];
}

/** mm:ss a km. */
export function paceLabel(secPerKm: number): string {
  const rounded = Math.round(secPerKm / 5) * 5;
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}
