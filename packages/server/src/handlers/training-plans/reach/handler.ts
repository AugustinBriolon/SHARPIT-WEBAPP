import { NextResponse } from 'next/server';
import { raceDemandsFor } from '@sharpit/app/lib/training/periodization/race-demands';
import { todayIsoDate } from '@sharpit/app/lib/health/activity-status';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { readAthleteForWeek } from '@sharpit/server/lib/coach/plan/week-engine/engine-plan';
import { getActiveTrainingPlan, getGoalById } from '@sharpit/server/lib/queries';
import { mondayOf } from '@sharpit/server/lib/training/season/rebase-season-service';
import { seasonReach } from '@sharpit/server/lib/training/season/season-reach';

/** Where the athlete's settings lead, against what their race asks; null without a known race. */
export async function GET() {
  try {
    const athleteId = await getCurrentAthleteId();
    const plan = await getActiveTrainingPlan(athleteId);
    const goal = plan?.goalId ? await getGoalById(athleteId, plan.goalId) : null;
    const demands = raceDemandsFor(goal?.raceFormat);
    if (!plan || !demands) {
      return NextResponse.json(null);
    }
    const monday = mondayOf(todayIsoDate()).toISOString().slice(0, 10);
    const { input } = await readAthleteForWeek(athleteId, {
      start: new Date(`${monday}T00:00:00`),
      days: 7,
      asked: [],
      targetLoad: null,
      phase: null,
      focus: null,
      goalId: plan.goalId,
    });
    const kept = Object.values(input.profile?.histories ?? {}).reduce(
      (sum, history) => sum + history.perWeek,
      0,
    );
    return NextResponse.json(seasonReach(input, demands, Math.max(3, Math.round(kept))));
  } catch (error) {
    console.error('[training-plans/reach]', error);
    return NextResponse.json({ error: 'Impossible de lire la saison' }, { status: 500 });
  }
}
