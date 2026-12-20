/**
 * What each coach data card reads, and the words the coach is told of it. One reader per card:
 * the read tools the model may call and the card the server lays itself (ADR-220) run the same
 * one, so a card shows the same figures whoever asked for it (ADR-119).
 */
import { addDays, format, startOfDay, subDays } from 'date-fns';
import {
  coachDataCardOutput,
  type CoachDataCard,
  type CoachDataCardKind,
  type CoachDataCardOutput,
  type CoachDataCardPart,
} from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import { trainingDayIdNow } from '@sharpit/server/lib/athlete-state/freshness-service';
import { getOrBuildAthleteSnapshot } from '@sharpit/server/lib/athlete-state/snapshot-service';
import {
  dayScoresCard,
  roundedBand,
  roundedScore,
} from '@sharpit/server/lib/coach/chat/tools/coach-insights-cards';
import {
  formatCompareSleepVsReadinessMarkdown,
  formatExplainDayScoresMarkdown,
  formatExplainTargetBandMarkdown,
} from '@sharpit/server/lib/coach/chat/tools/coach-insights-format';
import {
  formatNutritionDayMarkdown,
  formatTrainingLoadMarkdown,
  formatWeekAheadMarkdown,
} from '@sharpit/server/lib/coach/chat/widgets/coach-widget-format';
import { buildNutritionViewModel } from '@sharpit/server/lib/presentation/nutrition/nutrition';
import { loadV1DayScores } from '@sharpit/server/lib/presentation/v1/day-scores';
import {
  projectCalibration,
  TRAINING_LOAD_WINDOW_DAYS,
} from '@sharpit/server/lib/presentation/v1/training-load';
import { getHealthEntries, getPlannedSessionsForCoach } from '@sharpit/server/lib/queries';
import {
  loadAthletePmcPoints,
  loadDailyTrainingStressEntries,
} from '@sharpit/server/lib/training/pmc/pmc-server';
import { slicePmcWindow } from '@sharpit/app/lib/training/pmc/pmc';

type CardOf<K extends CoachDataCardKind> = Extract<CoachDataCard, { kind: K }>;

/** Noon UTC of a training day: the reference instant the day's readers share. */
const noonOf = (trainingDayId: string) => new Date(`${trainingDayId}T12:00:00.000Z`);

export async function readDayScoresCard(
  athleteId: string,
  trainingDayId = trainingDayIdNow(),
): Promise<CoachDataCardOutput> {
  const [scores, snapshot] = await Promise.all([
    loadV1DayScores(athleteId, trainingDayId),
    getOrBuildAthleteSnapshot(athleteId, trainingDayId),
  ]);
  const readiness = snapshot.readiness ?? null;
  return coachDataCardOutput(
    formatExplainDayScoresMarkdown({ trainingDayId, scores, readiness }),
    dayScoresCard(trainingDayId, scores, readiness),
  );
}

/** Null when the day has no effort target (too little data). */
export async function readTargetBandCard(
  athleteId: string,
  trainingDayId = trainingDayIdNow(),
): Promise<CoachDataCardOutput | null> {
  const [scores, snapshot] = await Promise.all([
    loadV1DayScores(athleteId, trainingDayId),
    getOrBuildAthleteSnapshot(athleteId, trainingDayId),
  ]);
  if (!scores.targetBand) {
    return null;
  }
  const readiness = snapshot.readiness ?? null;
  return coachDataCardOutput(
    formatExplainTargetBandMarkdown({ trainingDayId, band: scores.targetBand, readiness }),
    {
      kind: 'targetBand',
      trainingDayId,
      band: roundedBand(scores.targetBand),
      readiness: roundedScore(readiness),
    },
  );
}

export async function readSleepVsReadinessCard(
  athleteId: string,
  windowDays: 7 | 14 = 7,
): Promise<CoachDataCardOutput> {
  const ref = new Date();
  const entries = await getHealthEntries(athleteId, windowDays + 1, ref);
  const cutoff = subDays(startOfDay(ref), windowDays - 1);
  const points = entries
    .filter((entry) => entry.date >= cutoff)
    .map((entry) => ({
      trainingDayId: format(entry.date, 'yyyy-MM-dd'),
      sleepMinutes: entry.sleepMinutes ?? null,
      readiness: entry.recoveryScore ?? null,
    }))
    .sort((a, b) => a.trainingDayId.localeCompare(b.trainingDayId));
  return coachDataCardOutput(formatCompareSleepVsReadinessMarkdown(points, windowDays), {
    kind: 'sleepVsReadiness',
    windowDays,
    points: points.map((point) => ({ ...point, readiness: roundedScore(point.readiness) })),
  });
}

const intake = (consumed: number, goal: number | null | undefined) => ({
  consumed: Math.round(consumed),
  goal: typeof goal === 'number' && goal > 0 ? Math.round(goal) : null,
});

/** Today's food log against its goals; null when no day is on record. */
export async function readNutritionDayCard(
  athleteId: string,
  trainingDayId = trainingDayIdNow(),
): Promise<CoachDataCardOutput | null> {
  const day = (await buildNutritionViewModel(athleteId, trainingDayId)).selectedDay;
  if (!day) {
    return null;
  }
  const goals = day.goalsProgress;
  const card: CardOf<'nutritionDay'> = {
    kind: 'nutritionDay',
    trainingDayId,
    calories: intake(day.calories, goals?.calories.goal),
    protein: intake(day.protein, goals?.protein.goal),
    carbohydrates: intake(day.carbohydrates, goals?.carbohydrates.goal),
    fat: intake(day.fat, goals?.fat.goal),
  };
  return coachDataCardOutput(formatNutritionDayMarkdown(card), card);
}

/** Fitness, fatigue and freshness today with six weeks of freshness; null before any load. */
export async function readTrainingLoadCard(
  athleteId: string,
  trainingDayId = trainingDayIdNow(),
): Promise<CoachDataCardOutput | null> {
  const refDate = noonOf(trainingDayId);
  const [pmcPoints, dailyStress] = await Promise.all([
    loadAthletePmcPoints(athleteId, { refDate }),
    loadDailyTrainingStressEntries(athleteId, { refDate }),
  ]);
  const days = slicePmcWindow(pmcPoints, TRAINING_LOAD_WINDOW_DAYS, refDate);
  const today = days.at(-1);
  if (!today) {
    return null;
  }
  const card: CardOf<'trainingLoad'> = {
    kind: 'trainingLoad',
    trainingDayId,
    fitness: Math.round(today.ctl),
    fatigue: Math.round(today.atl),
    form: Math.round(today.tsb),
    formSeries: days.map((day) => Math.round(day.tsb)),
    calibrating: projectCalibration(dailyStress, refDate).status === 'calibrating',
  };
  return coachDataCardOutput(formatTrainingLoadMarkdown(card), card);
}

/** The seven days from today with what is planned on each. */
export async function readWeekAheadCard(
  athleteId: string,
  trainingDayId = trainingDayIdNow(),
): Promise<CoachDataCardOutput> {
  const first = new Date(`${trainingDayId}T00:00:00.000Z`);
  const sessions = await getPlannedSessionsForCoach(athleteId, {
    from: first,
    to: addDays(first, 6),
  });
  const card: CardOf<'weekAhead'> = {
    kind: 'weekAhead',
    days: Array.from({ length: 7 }, (_, index) => {
      const dayId = dayKeyFromDate(addDays(first, index));
      return {
        trainingDayId: dayId,
        sessions: sessions
          .filter((session) => dayKeyFromDate(session.date) === dayId)
          .map((session) => ({
            title: session.title,
            type: session.type,
            durationMin: session.durationMin ?? null,
            intensity: session.intensity ?? null,
            completed: session.completed,
          })),
      };
    }),
  };
  return coachDataCardOutput(formatWeekAheadMarkdown(card), card);
}

const READERS: Record<
  CoachDataCardKind,
  (athleteId: string) => Promise<CoachDataCardOutput | null>
> = {
  dayScores: readDayScoresCard,
  targetBand: readTargetBandCard,
  sleepVsReadiness: readSleepVsReadinessCard,
  nutritionDay: readNutritionDayCard,
  trainingLoad: readTrainingLoadCard,
  weekAhead: readWeekAheadCard,
};

/**
 * A card with nothing on it is not laid: no score read, no night, nothing eaten and no goal, no
 * session in seven days. The coach then answers in words, which say what is missing.
 */
export function hasSomethingToShow(card: CoachDataCard): boolean {
  switch (card.kind) {
    case 'dayScores':
      return [card.energyBank, card.stress, card.targetBand, card.readiness].some(
        (value) => value !== null,
      );
    case 'targetBand':
      return true;
    case 'sleepVsReadiness':
      return card.points.filter((point) => point.sleepMinutes !== null).length >= 2;
    case 'nutritionDay':
      return card.calories.consumed > 0 || card.calories.goal !== null;
    case 'trainingLoad':
      return card.formSeries.length >= 7;
    case 'weekAhead':
      return card.days.some((day) => day.sessions.length > 0);
  }
}

/**
 * The card of a kind, ready to lay in the answer; null when there is nothing to show or the read
 * failed — a card is an extra, it never takes the answer down.
 */
export async function layCoachCard(
  kind: CoachDataCardKind,
  athleteId: string,
): Promise<CoachDataCardPart | null> {
  try {
    const output = await READERS[kind](athleteId);
    if (!output?.card || !output.schemaVersion || !hasSomethingToShow(output.card)) {
      return null;
    }
    return { schemaVersion: output.schemaVersion, card: output.card, markdown: output.markdown };
  } catch (error) {
    console.error('[coach-chat] card read failed', { kind, error });
    return null;
  }
}
