import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { DAY_HEART_SLOT_MINUTES, loadDayHeart } from '@sharpit/server/lib/body/day-heart';

/** The heart through one day, for the ring of the iPhone app (ADR-223). Empty when none was read. */
export async function GET(request: NextRequest) {
  const trainingDayId = request.nextUrl.searchParams.get('trainingDayId') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trainingDayId)) {
    return NextResponse.json({ code: 'INVALID_TRAINING_DAY' }, { status: 400 });
  }
  try {
    const bpm = await loadDayHeart(await getCurrentAthleteId(), trainingDayId);
    return NextResponse.json({
      apiVersion: 1,
      trainingDayId,
      slotMinutes: DAY_HEART_SLOT_MINUTES,
      bpm,
    });
  } catch (error) {
    console.error('[api/v1/body/heart]', { ok: false, hasError: Boolean(error) });
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
