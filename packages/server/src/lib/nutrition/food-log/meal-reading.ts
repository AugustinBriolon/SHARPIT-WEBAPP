/**
 * « La lecture du coach » (ADR-216): one to three sentences reading a photographed meal against
 * the athlete's day. Rules only — no model call — and every figure in a sentence is computed
 * from the inputs. What is not known is not said.
 */

export type MealReadingInput = {
  /** The meal as served to the athlete: the sum of its foods. */
  meal: { kcal: number; protein: number; carbs: number };
  /** The day's targets; null where the athlete set none. */
  targets: { kcal: number | null; proteinG: number | null };
  /** What the day's log already holds, this meal excluded. */
  eaten: { protein: number };
  session: SessionNearMeal | null;
};

/** A session the meal fuels (it starts within four hours) or follows (it ended within two). */
export type SessionNearMeal = { timing: 'before'; startsInMinutes: number } | { timing: 'after' };

export type DaySession = {
  /** The planned start, in minutes after the athlete's local midnight; null without a time. */
  startMinute: number | null;
  completed: boolean;
  /**
   * When the linked activity really ended, in minutes after that same midnight; null without a
   * linked activity. The planned time says nothing of when a session was done.
   */
  endedMinute: number | null;
};

/**
 * When a recorded activity ended, in minutes after the day's midnight. `Activity.date` is the
 * athlete's wall clock written as UTC, as `dayStart` is, and `duration` is in seconds.
 */
export function activityEndMinute(
  activity: { date: Date; duration: number | null } | null,
  dayStart: Date,
): number | null {
  if (!activity || activity.duration === null) {
    return null;
  }
  return Math.round(
    (activity.date.getTime() + activity.duration * 1_000 - dayStart.getTime()) / 60_000,
  );
}

const FUEL_WINDOW_MINUTES = 4 * 60;
const RECOVERY_WINDOW_MINUTES = 2 * 60;

/**
 * The session a meal eaten at `nowMinute` relates to: the next one still to do when it starts
 * within four hours, else one whose recorded activity ended at most two hours ago. A session
 * without a time, or done without a linked activity, says nothing.
 * shortcut: reads the athlete's current day only, so a meal near midnight misses tomorrow's
 * early session; widen the query to two days if that case is asked for.
 */
export function sessionNearMeal(sessions: DaySession[], nowMinute: number): SessionNearMeal | null {
  const [startsIn] = sessions
    .filter((session) => !session.completed && session.startMinute !== null)
    .map((session) => session.startMinute! - nowMinute)
    .filter((minutes) => minutes > 0 && minutes <= FUEL_WINDOW_MINUTES)
    .sort((a, b) => a - b);
  if (startsIn !== undefined) {
    return { timing: 'before', startsInMinutes: startsIn };
  }
  const justDone = sessions.some((session) => {
    if (session.endedMinute === null) {
      return false;
    }
    const endedAgo = nowMinute - session.endedMinute;
    return endedAgo >= 0 && endedAgo <= RECOVERY_WINDOW_MINUTES;
  });
  return justDone ? { timing: 'after' } : null;
}

/** A share worth a sentence: a known target and at least one percent of it. */
function percentOf(part: number, target: number | null): number | null {
  if (target === null || target <= 0) {
    return null;
  }
  const percent = Math.round((part / target) * 100);
  return percent >= 1 ? percent : null;
}

function coverageSentence({ meal, targets }: MealReadingInput): string | null {
  const energy = percentOf(meal.kcal, targets.kcal);
  const protein = percentOf(meal.protein, targets.proteinG);
  if (energy !== null && protein !== null) {
    return `Ce repas couvre ${energy} % de ta cible d'énergie du jour et ${protein} % de ta cible de protéines.`;
  }
  if (energy !== null) {
    return `Ce repas couvre ${energy} % de ta cible d'énergie du jour.`;
  }
  return protein === null ? null : `Ce repas couvre ${protein} % de ta cible de protéines du jour.`;
}

function proteinLeftSentence({ meal, targets, eaten }: MealReadingInput): string | null {
  if (targets.proteinG === null || targets.proteinG <= 0) {
    return null;
  }
  const left = Math.round(targets.proteinG - eaten.protein - meal.protein);
  if (left > 0) {
    return `Avec ce repas, il te reste ${left} g de protéines à trouver aujourd'hui.`;
  }
  return left === 0
    ? 'Avec ce repas, ta cible de protéines du jour est atteinte.'
    : `Avec ce repas, tu dépasses ta cible de protéines du jour de ${-left} g.`;
}

/** « 45 min », « 2 h », « 2 h 30 ». */
function inHoursAndMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`;
}

function carbsSentence({ meal, session }: MealReadingInput): string | null {
  const carbs = Math.round(meal.carbs);
  if (session === null || carbs < 1) {
    return null;
  }
  return session.timing === 'before'
    ? `Ta séance commence dans ${inHoursAndMinutes(session.startsInMinutes)} : ce repas apporte ${carbs} g de glucides.`
    : `Tu as fini ta séance il y a moins de deux heures : ce repas apporte ${carbs} g de glucides.`;
}

/** Up to three sentences, in reading order; empty when nothing true can be said. */
export function mealReading(input: MealReadingInput): string[] {
  return [coverageSentence(input), proteinLeftSentence(input), carbsSentence(input)].filter(
    (sentence): sentence is string => sentence !== null,
  );
}
