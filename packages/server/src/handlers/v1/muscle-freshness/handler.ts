import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { z } from 'zod';
import { athleteTimeZone, localDayAndMinute } from '@sharpit/server/lib/athlete-time-zone';
import {
  canOverride,
  isMuscle,
  setMuscleFreshnessOverride,
} from '@sharpit/server/lib/strength/muscle-freshness-override';
import { loadMuscleDay } from '@sharpit/server/lib/strength/muscle-timeline';

/**
 * How recovered each muscle is on a training day (ADR-151). Free: the athlete's own data.
 * `trainingDayId` defaults to today; a past day is read at its last minute.
 */
export async function GET(request: NextRequest) {
  const asked = new URL(request.url).searchParams.get('trainingDayId');

  if (asked !== null && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) {
    return NextResponse.json({ code: 'INVALID_TRAINING_DAY' }, { status: 400 });
  }

  try {
    const athleteId = await getCurrentAthleteId();
    // Sessions are stored at the athlete's wall clock written as UTC: « now » is read the same
    // way, or the run just finished stays in the future for as long as the zone's offset.
    const { dayId, minute } = localDayAndMinute(new Date(), await athleteTimeZone(athleteId));
    const now = new Date(Date.parse(`${dayId}T00:00:00.000Z`) + minute * 60_000);
    const trainingDayId = asked ?? dayId;
    const endOfDay = new Date(`${trainingDayId}T23:59:59.999Z`);
    const asOf = endOfDay < now ? endOfDay : now;
    // The athlete's word over the computation, for 48 h (ADR-158), and the days around (ADR-265).
    const { muscles, timeline } = await loadMuscleDay(athleteId, asOf, now);
    return NextResponse.json({
      apiVersion: 1,
      trainingDayId,
      asOf: asOf.toISOString(),
      muscles,
      timeline,
    });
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
