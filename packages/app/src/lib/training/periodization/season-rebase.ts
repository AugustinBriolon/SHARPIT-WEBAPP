import type { PlanPhase } from '@prisma/client';
import { addDays } from 'date-fns';
import {
  applyStepRaces,
  climbTowardRace,
  DELOAD_FOCUS,
  LOAD_PER_HOUR,
  nextWeekCap,
  PHASE_FOCUS,
  type MacroWeekDraft,
  type StepRace,
} from './periodization';
import type { RaceDemands } from './race-demands';

/**
 * The season read again from what was trained (ADR-226). A plan written once kept climbing while
 * the athlete did not; each Monday the weeks ahead start over from the load really held, with the
 * phases, the race and its taper where they were. Pure: `season-rebase-service.ts` feeds it.
 */

/** Weeks looked back on: two cycles, so that a trip does not hide what was held before it. */
export const REBASE_LOOKBACK_WEEKS = 8;
/** The last cycle, its light week included: what the athlete does now. */
const CYCLE_WEEKS = 4;
/**
 * Trained within this share of what was asked, the plan is held as it was. A missed session a
 * week is still on track: lowered for it, a season would shrink a little every Monday.
 */
const ON_TRACK = { low: 0.75, high: 1.2 };
/** A week at this share of the load held counts as a loaded one. */
const LOADED_SHARE = 0.85;
/** Three loaded weeks, then a light one. */
const LOADED_WEEKS_BEFORE_DELOAD = 3;
/** Under half the load held, a week was off. */
const WEEK_OFF_SHARE = 0.5;
/** The first week back, at most: 60 to 70 % of what was held (`knowledge/`, ADR-250). */
const RETURN_SHARE = 0.7;
/** Never under this share of the load the fitness itself stands for. */
const FITNESS_FLOOR = 0.8;
/** A race without known demands: the peak the plan was drawn with, against its first load. */
const RELATIVE_PEAK = 1.08;

const GROWTH: readonly PlanPhase[] = ['BASE', 'BUILD', 'PEAK'];

export type PastWeek = {
  weekStart: Date;
  load: number;
  targetLoad: number | null;
  /** What the sessions planned that week added up to; a week may hold less than the season asks. */
  planned?: number;
  /** The plan asked for a light week. */
  light?: boolean;
};

/** Whether the last weeks were trained near what was asked; null under two weeks to compare. */
export function isOnTrack(past: readonly PastWeek[]): boolean | null {
  const asked = past.slice(-CYCLE_WEEKS).filter((week) => (week.targetLoad ?? 0) > 0);
  if (asked.length < 2) {
    return null;
  }
  // Judged on what was planned: an athlete who did every session is on track, whatever the slots left out.
  const target = asked.reduce(
    (sum, week) => sum + Math.min(week.targetLoad!, week.planned || week.targetLoad!),
    0,
  );
  const share = asked.reduce((sum, week) => sum + week.load, 0) / target;
  return share >= ON_TRACK.low && share <= ON_TRACK.high;
}

/** One week far under the load held, which the plan had not asked to be light. */
function wasMissed(week: PastWeek | undefined): boolean {
  if (!week || week.light) {
    return false;
  }
  const asked = week.planned || week.targetLoad;
  return !asked || week.load < asked * ON_TRACK.low;
}

const secondHeaviest = (weeks: readonly PastWeek[]) =>
  weeks.map((week) => week.load).sort((a, b) => b - a)[1] ?? 0;

export type HeldLoad = {
  /** The weekly load the athlete holds now. */
  load: number;
  /** What they held over two cycles: regained faster than it was built. */
  before: number;
  /** A week missed or more: the weeks ahead start lower, whatever was asked of them. */
  comingBack: boolean;
};

/**
 * The second heaviest week of the last four, so that neither one big week nor a light one sets
 * it. After a week missed or two weeks off, seven tenths of what was held before, a tenth less for
 * each week more: one missed week used to be paid back, the next asking more than the one lost.
 */
export function heldLoad(past: readonly PastWeek[], ctl: number): HeldLoad {
  const before = secondHeaviest(past);
  const weeksOff = past.length - 1 - past.findLastIndex((w) => w.load >= before * WEEK_OFF_SHARE);
  const comingBack = before > 0 && (weeksOff >= 2 || (weeksOff === 1 && wasMissed(past.at(-1))));
  const now = comingBack
    ? before * Math.max(0.4, Math.min(RETURN_SHARE, 0.9 - weeksOff * 0.1))
    : secondHeaviest(past.slice(-CYCLE_WEEKS));
  const load = Math.round(Math.max(now, ctl * 7 * FITNESS_FLOOR));
  return { load, before: Math.max(load, Math.round(before)), comingBack };
}

/** The light weeks ahead: one after three loaded weeks, counted from the weeks really trained. */
function withDeloads<T extends MacroWeekDraft>(
  weeks: readonly T[],
  past: readonly PastWeek[],
  held: number,
): T[] {
  const lastLight = past.findLastIndex((week) => week.light || week.load < held * LOADED_SHARE);
  let loaded = Math.min(LOADED_WEEKS_BEFORE_DELOAD, past.length - 1 - lastLight);
  return weeks.map((week) => {
    const isDeload =
      (week.phase === 'BASE' || week.phase === 'BUILD') && loaded >= LOADED_WEEKS_BEFORE_DELOAD;
    loaded = isDeload ? 0 : loaded + 1;
    return { ...week, isDeload, focus: isDeload ? DELOAD_FOCUS : PHASE_FOCUS[week.phase] };
  });
}

export type SeasonRebase = {
  weeks: MacroWeekDraft[];
  /** The weekly load the weeks ahead start from. */
  heldLoad: number;
  /** The hours the heaviest week reaches, against what the race asks. */
  reachedPeakHours: number;
};

/**
 * The weeks from `from` on, drawn again from the load held. Null when the plan stands: the
 * athlete is on track, or the taper has begun and there is nothing left to build.
 */
export function rebaseSeason(input: {
  weeks: readonly MacroWeekDraft[];
  /** Monday of the first week to draw again. */
  from: Date;
  /** The full weeks before `from`, oldest first. */
  past: readonly PastWeek[];
  ctl: number;
  /** The fitness the plan was drawn with, for a race without known demands. */
  baselineCtl: number;
  demands: RaceDemands | null;
  stepRaces: StepRace[];
}): SeasonRebase | null {
  const ahead = input.weeks.filter((week) => week.weekStart >= input.from);
  const [first] = ahead;
  if (!first || !GROWTH.includes(first.phase)) {
    return null;
  }
  const held = heldLoad(input.past, input.ctl);
  if (!held.comingBack && isOnTrack(input.past) !== false) {
    return null;
  }
  // One step above the load held: started at it, a season read each Monday would never climb.
  const startLoad = held.comingBack
    ? held.load
    : nextWeekCap(held.load / LOAD_PER_HOUR, held.before / LOAD_PER_HOUR) * LOAD_PER_HOUR;
  const demands = input.demands ?? {
    peakWeeklyHours: (input.baselineCtl * 7 * RELATIVE_PEAK) / LOAD_PER_HOUR,
    longRideHours: null,
    longRunHours: null,
  };
  const stepsAhead = input.stepRaces.filter((race) => addDays(race.date, 7) >= input.from);
  const climb = climbTowardRace(
    withDeloads(ahead, input.past, held.load),
    startLoad,
    demands,
    stepsAhead,
    held.before / LOAD_PER_HOUR,
  );
  return {
    weeks: applyStepRaces(climb.weeks, stepsAhead),
    heldLoad: held.load,
    reachedPeakHours: climb.reachedPeakHours,
  };
}
