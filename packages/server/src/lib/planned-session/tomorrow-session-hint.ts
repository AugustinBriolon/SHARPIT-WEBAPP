import { addTrainingDays } from '@sharpit/core/training/training-day';
import { prisma } from '@sharpit/db/client';
import {
  pickTomorrowSessionHint,
  type TomorrowSessionHint,
} from '@sharpit/app/lib/daily-phase/evening-context';

/** The first session still to do the day after `trainingDayId`, as the evening copy names it. */
export async function loadTomorrowSessionHint(
  athleteId: string,
  trainingDayId: string,
): Promise<TomorrowSessionHint | null> {
  const tomorrowId = addTrainingDays(trainingDayId, 1);
  const sessions = await prisma.plannedSession.findMany({
    where: { athleteId, date: new Date(`${tomorrowId}T00:00:00.000Z`) },
    select: { date: true, type: true, startTime: true, completed: true, activityId: true },
  });
  // Noon keeps the day the same whatever the server's zone.
  return pickTomorrowSessionHint(new Date(`${trainingDayId}T12:00:00`), sessions);
}
