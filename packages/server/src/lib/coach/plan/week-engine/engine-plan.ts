import type { PlanPhase } from '@prisma/client';
import { addDays, format } from 'date-fns';
import type { GateRestriction } from '@sharpit/app/lib/plan-gate/types';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { buildGateContext } from '@sharpit/server/lib/plan-gate/build-context';
import { getPlannedSessionsForCoach } from '@sharpit/server/lib/queries';
import { buildWeek, type EngineWeek } from './week-engine';

/** Weeks of past planned sessions read for the sports the athlete keeps. */
const HISTORY_DAYS = 84;
const PLAN_PHASES: readonly PlanPhase[] = ['BASE', 'BUILD', 'PEAK', 'TAPER', 'RACE'];

/**
 * Which generator writes a week. The engine by default (ADR-201); `SHARPIT_PLAN_GENERATOR=model`
 * brings back the language model for one release, should the engine need to be stood down.
 */
export function usesWeekEngine(): boolean {
  return process.env.SHARPIT_PLAN_GENERATOR !== 'model';
}

export function planPhaseOf(value: string | null | undefined): PlanPhase | null {
  return PLAN_PHASES.find((phase) => phase === value) ?? null;
}

/** The engine's week for an athlete: the Gate's own reading of them, and their history. */
export async function buildEngineWeek(
  athleteId: string,
  input: {
    start: Date;
    days: number;
    asked: readonly GateRestriction[];
    targetLoad: number | null;
    phase: PlanPhase | null;
    races: readonly { date: Date | string }[];
  },
): Promise<EngineWeek> {
  const now = new Date();
  const [{ context }, history] = await Promise.all([
    buildGateContext({
      athleteId,
      trainingDayId: computeTrainingDayId(input.start > now ? now : input.start),
      proposals: [],
      planWindow: { start: input.start, days: input.days },
      asked: [...input.asked],
      now,
    }),
    getPlannedSessionsForCoach(athleteId, {
      from: addDays(input.start, -HISTORY_DAYS),
      to: addDays(input.start, -1),
    }),
  ]);
  return buildWeek({
    start: input.start,
    days: input.days,
    gate: context,
    targetLoad: input.targetLoad,
    phase: input.phase,
    races: input.races.map((race) =>
      typeof race.date === 'string' ? race.date.slice(0, 10) : format(race.date, 'yyyy-MM-dd'),
    ),
    history: history.map((session) => ({
      date: format(session.date, 'yyyy-MM-dd'),
      type: session.type,
      intensity: session.intensity,
      completed: session.completed,
    })),
    locale: currentLocale(),
  });
}
