import type { ActivityType, PlannedSession } from '@prisma/client';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import type { BodySignal } from '@sharpit/app/lib/decision-memory/types';
import { isStrengthLikeMorningSport } from '@sharpit/app/lib/morning-recalibration/sport-intensity-labels';
import { isHardIntensity } from '@sharpit/app/lib/planned-session/endurance/session-dose';
import type { AthleteThresholds } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { addTrainingDays, computeTrainingDayId } from '@sharpit/core/training/training-day';
import { prisma } from '@sharpit/db/client';
import { readBodySignals } from '@sharpit/server/lib/morning-recalibration/body-signals';
import { athleteThresholds } from '@sharpit/server/lib/planned-session/session-steps';
import { getAthleteProfile, getHealthEntries } from '@sharpit/server/lib/queries';

/** Seven recent nights and the four weeks before them. */
const NIGHTS_READ = 36;
/** An effort rated this high was hard, whatever the plan called it. */
const HARD_RPE = 7;

const dateOf = (trainingDayId: string): Date => new Date(`${trainingDayId}T00:00:00Z`);

export type Morning = {
  /** Today's sessions still to do. */
  sessions: PlannedSession[];
  signals: BodySignal[];
  thresholds: AthleteThresholds;
  /** False when the days around, or the rest of today, already hold the same kind of work. */
  mayRaise: (session: { id: string; type: ActivityType }) => boolean;
};

/** Today's sessions and what the body and the week say of them. Null with nothing left to do. */
export async function loadMorning(
  athleteId: string,
  trainingDayId: string,
  fatigueLevel: string | null,
): Promise<Morning | null> {
  const weekAgo = addTrainingDays(trainingDayId, -6);
  const tomorrow = addTrainingDays(trainingDayId, 1);
  const around = await prisma.plannedSession.findMany({
    where: { athleteId, date: { gte: dateOf(weekAgo), lte: dateOf(tomorrow) } },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { createdAt: 'asc' }],
  });
  const on = (day: string) => around.filter((session) => dayKeyFromDate(session.date) === day);
  const sessions = on(trainingDayId).filter((session) => !session.completed && !session.activityId);
  if (sessions.length === 0) {
    return null;
  }

  const [nights, profile, hardEfforts] = await Promise.all([
    getHealthEntries(athleteId, NIGHTS_READ, dateOf(trainingDayId)),
    getAthleteProfile(athleteId),
    prisma.activity.findMany({
      where: { athleteId, date: { gte: dateOf(weekAgo) }, rpe: { gte: HARD_RPE } },
      select: { date: true },
    }),
  ]);
  const isDone = (session: PlannedSession) => session.completed || session.activityId !== null;
  const isHardEndurance = (session: PlannedSession) =>
    !isStrengthLikeMorningSport(session.type) && isHardIntensity(session.intensity);
  const hardDays = [
    ...around
      .filter((session) => isDone(session) && isHardEndurance(session))
      .map((session) => dayKeyFromDate(session.date)),
    ...hardEfforts.map((effort) => computeTrainingDayId(effort.date)),
  ];
  const yesterday = addTrainingDays(trainingDayId, -1);

  return {
    sessions,
    signals: readBodySignals({
      today: trainingDayId,
      nights: nights.map((night) => ({
        day: dayKeyFromDate(night.date),
        hrv: night.hrv,
        restingHr: night.restingHr,
        sleepMinutes: night.sleepMinutes,
      })),
      fatigueLevel,
      hardDays,
    }),
    thresholds: athleteThresholds(profile),
    mayRaise: ({ id, type }) => {
      const others = on(trainingDayId).filter((session) => session.id !== id);
      return isStrengthLikeMorningSport(type)
        ? ![...on(yesterday).filter(isDone), ...others, ...on(tomorrow)].some((session) =>
            isStrengthLikeMorningSport(session.type),
          )
        : ![...others, ...on(tomorrow)].some(isHardEndurance);
    },
  };
}
