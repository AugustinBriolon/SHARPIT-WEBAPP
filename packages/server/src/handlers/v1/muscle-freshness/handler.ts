import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { z } from 'zod';
import {
  canOverride,
  isMuscle,
  loadMuscleFreshnessForAthlete,
  setMuscleFreshnessOverride,
} from '@sharpit/server/lib/strength/muscle-freshness-override';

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
    // The athlete's word over the computation, for 48 h (ADR-158).
    const muscles = await loadMuscleFreshnessForAthlete(athleteId, asOf);
    return NextResponse.json({ apiVersion: 1, trainingDayId, asOf: asOf.toISOString(), muscles });
  } catch (error) {
    console.error('[api/v1/muscle-freshness]', { ok: false, hasError: Boolean(error) });
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

const overrideSchema = z.object({
  muscle: z.string().refine(isMuscle),
  /** Null gives the muscle back to the computation. */
  freshnessPct: z.number().min(0).max(100).nullable(),
});

/**
 * The athlete sets how fresh a muscle is (ADR-158): held 48 hours, then the computation takes
 * over again. The plan and the coach read the same value.
 */
export async function PUT(request: NextRequest) {
  const parsed = overrideSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isMuscle(parsed.data.muscle)) {
    return NextResponse.json({ code: 'INVALID_OVERRIDE' }, { status: 400 });
  }
  if (!canOverride()) {
    return NextResponse.json({ code: 'UNAVAILABLE' }, { status: 503 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    await setMuscleFreshnessOverride(athleteId, parsed.data.muscle, parsed.data.freshnessPct);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[api/v1/muscle-freshness] PUT', { ok: false, hasError: Boolean(error) });
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
