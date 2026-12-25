import type { PlanPhase } from '@prisma/client';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { weekKeyOf } from '@sharpit/server/lib/plan-gate/week-key';

/** What a week asks of the main lifts, and of the small jumps before them (ADR-233). */
export type StrengthDose = {
  sets: number;
  reps: number;
  /** Repetitions kept in reserve at the end of each set. */
  reserve: number;
  jumps: { sets: number; reps: number } | null;
  /** The light week of a block: fewer sets, no heavier than last time. */
  deload: boolean;
  /** Near the race strength is kept, not built: the shortest session that does it. */
  upkeep: boolean;
};

const jumps = (sets: number, reps: number) => ({ sets, reps });

/**
 * Technique and volume first, then heavy and short, then just enough to keep it: loads from 80 % of
 * the best single are what running economy answers to (Llanos-Lagos et al. 2024), and one session
 * a week held strength over twelve weeks of racing (Rønnestad et al. 2010).
 */
const EARLY_BASE = { sets: 3, reps: 8, reserve: 3, jumps: jumps(2, 20), upkeep: false };
const LATE_BASE = { sets: 4, reps: 5, reserve: 2, jumps: jumps(3, 20), upkeep: false };
const PAST_BASE: Record<Exclude<PlanPhase, 'BASE'>, Omit<StrengthDose, 'deload'>> = {
  BUILD: { sets: 3, reps: 5, reserve: 2, jumps: jumps(3, 20), upkeep: false },
  PEAK: { sets: 3, reps: 4, reserve: 2, jumps: jumps(2, 15), upkeep: true },
  TAPER: { sets: 2, reps: 3, reserve: 4, jumps: jumps(1, 20), upkeep: true },
  RACE: { sets: 2, reps: 3, reserve: 4, jumps: null, upkeep: true },
};
/** Weeks of the base spent on volume before the sets get heavier. */
const EARLY_BASE_WEEKS = 4;
/** A planned week this far under the one before is the block's light one. */
const LIGHTER_WEEK = 0.85;
/** With no plan, one week in four is light. */
const BLOCK_WEEKS = 4;
const DELOAD_SETS = 0.6;
const WEEK_MS = 7 * 86_400_000;

type Week = { index: number; weeks: GateContext['planWeeks'] };

function planWeekAt(gate: GateContext, start: Date): Week | null {
  const weeks = [...gate.planWeeks].sort((a, b) => a.weekStart.getTime() - b.weekStart.getTime());
  const index = weeks.findIndex((week) => weekKeyOf(week.weekStart) === weekKeyOf(start));
  return index >= 0 ? { index, weeks } : null;
}

/** How many weeks the plan has been in this week's phase, this one left out. */
function weeksInPhase({ index, weeks }: Week): number {
  let first = index;
  while (first > 0 && weeks[first - 1].phase === weeks[index].phase) {
    first -= 1;
  }
  return index - first;
}

function isDeload(week: Week | null, start: Date, phase: PlanPhase | null): boolean {
  if (phase === 'TAPER' || phase === 'RACE') {
    return false; // already light
  }
  if (!week) {
    return Math.floor(start.getTime() / WEEK_MS) % BLOCK_WEEKS === BLOCK_WEEKS - 1;
  }
  if (week.weeks[week.index].isDeload !== undefined) {
    return week.weeks[week.index].isDeload === true;
  }
  const load = week.weeks[week.index].targetLoad;
  const before = week.weeks[week.index - 1]?.targetLoad;
  return Boolean(load && before && load < before * LIGHTER_WEEK);
}

function baseDose(week: Week | null, phase: PlanPhase | null) {
  if (phase && phase !== 'BASE') {
    return PAST_BASE[phase];
  }
  return week && weeksInPhase(week) >= EARLY_BASE_WEEKS ? LATE_BASE : EARLY_BASE;
}

export function strengthDose(
  gate: GateContext,
  start: Date,
  phase: PlanPhase | null,
): StrengthDose {
  const week = planWeekAt(gate, start);
  const base = baseDose(week, phase);
  return isDeload(week, start, phase)
    ? {
        ...base,
        sets: Math.max(2, Math.round(base.sets * DELOAD_SETS)),
        reserve: base.reserve + 1,
        deload: true,
      }
    : { ...base, deload: false };
}
