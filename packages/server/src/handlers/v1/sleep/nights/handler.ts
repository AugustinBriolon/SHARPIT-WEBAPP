import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { todayTrainingDayIdForAthlete } from '@sharpit/server/lib/journal/wellness-checkin';
import { loadSleepNights } from '@sharpit/server/lib/sleep/sleep-reading-load';

/**
 * A month of nights in one answer (ADR-255), ending on `until` or on the athlete's today: the phone
 * turns from one to the next without asking again.
 */
export async function GET(request: NextRequest) {
  const until = request.nextUrl.searchParams.get('until');
  if (until !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until)))) {
    return NextResponse.json({ error: 'until doit être au format YYYY-MM-DD' }, { status: 400 });
  }

  try {
    const athleteId = await getCurrentAthleteId();
    const nights = await loadSleepNights(
      athleteId,
      until ?? (await todayTrainingDayIdForAthlete(athleteId)),
    );
    return NextResponse.json({ apiVersion: 1, nights });
  } catch (error) {
    console.error('[api/v1/sleep/nights]', { name: (error as Error)?.name });
    return NextResponse.json({ error: 'Impossible de charger les nuits' }, { status: 500 });
  }
}
