import { NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { coachInboxStatus } from '@sharpit/server/lib/coach/coach-inbox';
import { todayTrainingDayIdForAthlete } from '@sharpit/server/lib/journal/wellness-checkin';

/**
 * The coach's inbox (ADR-155): which conversation it is and when its messages arrived, so the
 * app can say what is new since the athlete last read it. Read-only; free like the history.
 */
export async function GET() {
  try {
    const athleteId = await getCurrentAthleteId();
    const today = await todayTrainingDayIdForAthlete(athleteId);
    return NextResponse.json({ apiVersion: 1, ...(await coachInboxStatus(athleteId, today)) });
  } catch (error) {
    console.error('[api/v1/coach/inbox]', { ok: false, hasError: Boolean(error) });
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
