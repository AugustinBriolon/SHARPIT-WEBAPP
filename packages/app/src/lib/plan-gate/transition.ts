import type { GoalPriority } from '@prisma/client';
import type { RaceShape } from '@sharpit/app/lib/goals/race-of-goal';

/**
 * The days that follow a race or an illness (ADR-250): what they may hold, worked out once and read
 * by both the week engine and the Gate. The lengths are coaching conventions, not thresholds a
 * study proved; the athlete's own mornings can only ease them further.
 */
export type TransitionWindow = {
  kind: 'RACE' | 'ILLNESS';
  /** First and last day, yyyy-MM-dd, both included. */
  from: string;
  to: string;
  /** Nothing longer than `SHORT_DAY_MINUTES`. */
  short: boolean;
  noRun: boolean;
  /** Share of a usual day's load these days may carry. */
  load: number;
};

export const SHORT_DAY_MINUTES = 45;
/** On an easy day of a transition, each sport stays under what counts as a long outing. */
export const EASY_DAY_MINUTES = { RUN: 55, BIKE: 85, SWIM: 40 } as const;
/** How far back a race or an illness is looked for: the longest recovery, and the week that follows. */
export const TRANSITION_LOOKBACK_DAYS = 28;

const RACE_LOAD = { first: 0.25, then: 0.5 };
const ILLNESS_LOAD = { first: 0.4, then: 0.7 };
const ILLNESS_DAYS = { least: 2, most: 7 };

const DAY_MS = 86_400_000;

export function shiftDay(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

type RaceRecovery = { noRun: number; easy: number };

const SHORT_RACE: RaceRecovery = { noRun: 1, easy: 3 };
const MIDDLE_RACE: RaceRecovery = { noRun: 3, easy: 7 };
const HALF_IRON: RaceRecovery = { noRun: 5, easy: 14 };
const MARATHON: RaceRecovery = { noRun: 7, easy: 14 };
const FULL_IRON: RaceRecovery = { noRun: 10, easy: 21 };

/** The recovery a race asks, by what it does to the legs: the run first, then the hours. */
export function raceRecovery({ discipline, runM, bikeM, swimM }: RaceShape): RaceRecovery {
  switch (discipline) {
    case 'RUN':
    case 'TRAIL': {
      if (runM === null) {
        return MIDDLE_RACE;
      }
      if (runM <= 12_000) {
        return SHORT_RACE;
      }
      if (runM <= 25_000) {
        return MIDDLE_RACE;
      }
      return runM <= 45_000 ? MARATHON : FULL_IRON;
    }
    case 'BIKE':
      return bikeM !== null && bikeM <= 100_000 ? SHORT_RACE : MIDDLE_RACE;
    case 'SWIM':
      return swimM !== null && swimM <= 5_000 ? SHORT_RACE : MIDDLE_RACE;
    default: {
      if (runM === null) {
        return MIDDLE_RACE;
      }
      if (runM <= 5_500) {
        return SHORT_RACE;
      }
      if (runM <= 12_000) {
        return MIDDLE_RACE;
      }
      return runM <= 22_000 ? HALF_IRON : FULL_IRON;
    }
  }
}

/** A C race is a hard session: the day after only. A short B race keeps its three easy days. */
function recoveryFor(shape: RaceShape, priority: GoalPriority): RaceRecovery {
  const asked = raceRecovery(shape);
  if (priority === 'C') {
    return { noRun: 0, easy: 1 };
  }
  return priority === 'B' && asked.easy <= MIDDLE_RACE.easy ? SHORT_RACE : asked;
}

export type RaceRun = RaceShape & { date: string; priority: GoalPriority };

export function windowsAfterRace(race: RaceRun): TransitionWindow[] {
  const { noRun, easy } = recoveryFor(race, race.priority);
  const window = (first: number, last: number, isFirst: boolean): TransitionWindow[] =>
    last < first
      ? []
      : [
          {
            kind: 'RACE',
            from: shiftDay(race.date, first),
            to: shiftDay(race.date, last),
            short: isFirst,
            noRun: isFirst,
            load: isFirst ? RACE_LOAD.first : RACE_LOAD.then,
          },
        ];
  return [...window(1, noRun, true), ...window(noRun + 1, easy, false)];
}

/** As many careful days as days ill, two to seven: short first, then easy. */
export function windowsAfterIllness(illDays: readonly string[]): TransitionWindow[] {
  const ill = new Set(illDays);
  const windows: TransitionWindow[] = [];
  for (const last of [...ill].filter((day) => !ill.has(shiftDay(day, 1)))) {
    let length = 1;
    while (ill.has(shiftDay(last, -length))) {
      length += 1;
    }
    const careful = Math.min(ILLNESS_DAYS.most, Math.max(ILLNESS_DAYS.least, length));
    const half = Math.ceil(careful / 2);
    const base = { kind: 'ILLNESS' as const, noRun: false };
    windows.push(
      {
        ...base,
        from: shiftDay(last, 1),
        to: shiftDay(last, half),
        short: true,
        load: ILLNESS_LOAD.first,
      },
      {
        ...base,
        from: shiftDay(last, half + 1),
        to: shiftDay(last, careful),
        short: false,
        load: ILLNESS_LOAD.then,
      },
    );
  }
  return windows;
}

/** What binds a day: the most careful of the windows over it, or null when none is. */
export function transitionOn(
  windows: readonly TransitionWindow[] | undefined,
  day: string,
): TransitionWindow | null {
  const over = (windows ?? []).filter((window) => day >= window.from && day <= window.to);
  if (over.length === 0) {
    return null;
  }
  const [strictest] = [...over].sort((a, b) => a.load - b.load);
  return {
    ...strictest!,
    short: over.some((window) => window.short),
    noRun: over.some((window) => window.noRun),
  };
}

/** The longest an endurance session may last on a day of the window. */
export function longestOn(window: TransitionWindow, type: string): number {
  const easy = EASY_DAY_MINUTES[type as keyof typeof EASY_DAY_MINUTES] ?? Infinity;
  return window.short ? Math.min(SHORT_DAY_MINUTES, easy) : easy;
}
