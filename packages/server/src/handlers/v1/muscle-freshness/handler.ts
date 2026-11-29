import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { loadMuscleFreshness } from '@sharpit/server/lib/strength/muscle-freshness';

/**
 * How recovered each muscle is on a training day (ADR-151). Free: the athlete's own data.
 * `trainingDayId` defaults to today; a past day is read at its last minute.
 */
export async function GET(request: NextRequest) {
  const now = new Date();
  const trainingDayId =
    new URL(request.url).searchParams.get('trainingDayId') ?? now.toISOString().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(trainingDayId)) {
    return NextResponse.json({ code: 'INVALID_TRAINING_DAY' }, { status: 400 });
  }

  // shortcut: the day ends at 23:59 UTC, not on the athlete's clock — an hour off in Paris is
  // noise against a 20–30 h half-life; use athleteTimeZone if a late session reads wrong.
  const endOfDay = new Date(`${trainingDayId}T23:59:59.999Z`);
  const asOf = endOfDay < now ? endOfDay : now;

  try {
    const athleteId = await getCurrentAthleteId();
    const muscles = await loadMuscleFreshness(athleteId, asOf);
    return NextResponse.json({ apiVersion: 1, trainingDayId, asOf: asOf.toISOString(), muscles });
  } catch (error) {
    console.error('[api/v1/muscle-freshness]', { ok: false, hasError: Boolean(error) });
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
