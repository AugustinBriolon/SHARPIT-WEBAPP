import { NextRequest, NextResponse, after } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { prepareNutritionCoachReading } from '@sharpit/server/lib/nutrition/analysis/nutrition-analysis';
import { buildNutritionViewModel } from '@sharpit/server/lib/presentation/nutrition/nutrition';
import {
  fullDays,
  projectV1Nutrition,
  V1_NUTRITION_WEEKS,
  type V1NutritionCoachReading,
  type V1NutritionHistoryRow,
} from '@sharpit/server/lib/presentation/v1/nutrition';
import { prisma } from '@sharpit/db/client';
import { dedupeNutritionRowsByDay } from '@sharpit/app/lib/nutrition/food-log/nutrition-source';

/** The reading is an extra — a failure there must never take the day down. */
async function prepareReadingSafely(athleteId: string, dayId: string) {
  try {
    return await prepareNutritionCoachReading(athleteId, dayId);
  } catch (error) {
    console.error('[api/v1/nutrition] coach reading', error);
    return { view: null, generate: null };
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back full days are averaged. */
const FULL_DAYS_WINDOW = 180;

/** The weeks the calendar shows, the regularity's 14 days among them (stored at UTC midnight). */
async function loadHistoryRows(
  athleteId: string,
  trainingDayId: string,
): Promise<V1NutritionHistoryRow[]> {
  const end = new Date(`${trainingDayId}T00:00:00.000Z`);
  const start = new Date(end.getTime() - (V1_NUTRITION_WEEKS * 7 - 1) * DAY_MS);
  const rows = dedupeNutritionRowsByDay(
    await prisma.dailyNutrition.findMany({
      where: { athleteId, date: { gte: start, lte: end } },
      select: {
        date: true,
        provider: true,
        calories: true,
        goalCalories: true,
        exerciseCalories: true,
      },
    }),
  );
  return rows.map((row) => ({
    date: row.date.toISOString().slice(0, 10),
    calories: row.calories,
    goalCalories: row.goalCalories,
    exerciseCalories: row.exerciseCalories,
  }));
}

/** The energy of each meal logged lately, for what a full day holds. */
async function loadFullDays(athleteId: string, trainingDayId: string) {
  const end = new Date(`${trainingDayId}T00:00:00.000Z`);
  const meals = await prisma.foodLogEntry.groupBy({
    by: ['date', 'meal'],
    where: {
      athleteId,
      date: { gte: new Date(end.getTime() - FULL_DAYS_WINDOW * DAY_MS), lte: end },
    },
    _sum: { kcal: true },
  });
  return fullDays(
    meals.map((meal) => ({
      date: meal.date.toISOString().slice(0, 10),
      kcal: meal._sum.kcal ?? 0,
    })),
  );
}

/** No log, no reading; below Pro, the reading is announced rather than served. */
function coachReadingFor(
  connected: boolean,
  reading: Awaited<ReturnType<typeof prepareReadingSafely>> | null,
): V1NutritionCoachReading {
  if (!connected) {
    return null;
  }
  return reading ? reading.view : { state: 'pro_required' };
}

/**
 * The day's food log for native clients (ADR-040): intake against goals, meals and entries,
 * the coach's reading, and a week of calories for the day picker. The log is the athlete's
 * own data and open to all; the coach's reading is what SHARPIT adds, so it is SharpIt Pro
 * — below Pro it is neither generated nor served, only announced as `pro_required`.
 */
export async function GET(request: NextRequest) {
  const trainingDayId = new URL(request.url).searchParams.get('trainingDayId');

  if (!trainingDayId || !/^\d{4}-\d{2}-\d{2}$/.test(trainingDayId)) {
    return NextResponse.json(
      { error: 'trainingDayId est requis et doit être au format YYYY-MM-DD' },
      { status: 400 },
    );
  }

  try {
    const athleteId = await getCurrentAthleteId();
    const isPro = await isProAthlete(athleteId);
    const [viewModel, reading, historyRows, full] = await Promise.all([
      buildNutritionViewModel(athleteId, trainingDayId),
      isPro ? prepareReadingSafely(athleteId, trainingDayId) : null,
      loadHistoryRows(athleteId, trainingDayId),
      loadFullDays(athleteId, trainingDayId),
    ]);
    if (reading?.generate) {
      after(reading.generate);
    }
    return NextResponse.json(
      projectV1Nutrition(
        viewModel,
        trainingDayId,
        coachReadingFor(viewModel.connected, reading),
        historyRows,
        full,
      ),
    );
  } catch (error) {
    console.error('[api/v1/nutrition]', error);
    return NextResponse.json({ error: 'Impossible de produire la vue Nutrition' }, { status: 500 });
  }
}
