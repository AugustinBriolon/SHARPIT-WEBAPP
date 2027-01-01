import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { loadBodyDays } from '@sharpit/server/lib/body/body-days';
import { todayTrainingDayIdForAthlete } from '@sharpit/server/lib/journal/wellness-checkin';

/** A month of recovery and effort in one answer (ADR-256), ending on `until` or on the athlete's today. */
export async function GET(request: NextRequest) {
  const until = request.nextUrl.searchParams.get('until');
  if (until !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until)))) {
    return NextResponse.json({ error: 'until doit être au format YYYY-MM-DD' }, { status: 400 });
  }

  try {
    const athleteId = await getCurrentAthleteId();
    const today = await todayTrainingDayIdForAthlete(athleteId);
    const days = await loadBodyDays(athleteId, until ?? today, today);
    return NextResponse.json({ apiVersion: 1, days });
  } catch (error) {
    console.error('[api/v1/body/days]', { name: (error as Error)?.name });
    return NextResponse.json({ error: 'Impossible de charger les jours' }, { status: 500 });
  }
}
