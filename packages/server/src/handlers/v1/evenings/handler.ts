import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { loadEvenings } from '@sharpit/server/lib/evening-stretch/service';
import { eveningsFailed, isDayId } from './shared';

/** A week's stretching evenings (ADR-268): `?day=` any day of it, this week without one. */
export async function GET(request: NextRequest) {
  const day = request.nextUrl.searchParams.get('day') ?? undefined;
  if (day !== undefined && !isDayId(day)) {
    return NextResponse.json({ code: 'INVALID_DAY' }, { status: 400 });
  }
  try {
    return NextResponse.json(await loadEvenings(await getCurrentAthleteId(), day));
  } catch (error) {
    return eveningsFailed(error);
  }
}
