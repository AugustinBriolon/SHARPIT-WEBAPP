import { prisma } from '@sharpit/db/client';
import { minuteOfClock } from '@sharpit/server/lib/athlete-time-zone';
import { athleteClock } from '@sharpit/server/lib/push/quiet-hours';
import { foodLogDayDate, getNutritionTargets } from './food-log-service';
import { activityEndMinute, sessionNearMeal, type MealReadingInput } from './meal-reading';

/** What « La lecture du coach » reads besides the meal: the day's targets, log and sessions. */
export async function loadMealReadingContext(
  athleteId: string,
  now: Date = new Date(),
): Promise<Omit<MealReadingInput, 'meal'>> {
  const { dayId, minute } = await athleteClock(athleteId, now);
  const date = foodLogDayDate(dayId);
  const [targets, logged, sessions] = await Promise.all([
    getNutritionTargets(athleteId),
    prisma.foodLogEntry.aggregate({ where: { athleteId, date }, _sum: { protein: true } }),
    prisma.plannedSession.findMany({
      where: { athleteId, date },
      select: {
        startTime: true,
        completed: true,
        activity: { select: { date: true, duration: true } },
      },
    }),
  ]);
  return {
    targets: { kcal: targets.kcal, proteinG: targets.proteinG },
    eaten: { protein: logged._sum.protein ?? 0 },
    session: sessionNearMeal(
      sessions.map((session) => ({
        startMinute: minuteOfClock(session.startTime),
        completed: session.completed,
        endedMinute: activityEndMinute(session.activity, date),
      })),
      minute,
    ),
  };
}
