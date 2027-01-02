import { NextRequest, NextResponse } from 'next/server';
import { eveningSettingsPatchSchema } from '@sharpit/app/lib/evening-stretch/settings';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { saveEveningSettings } from '@sharpit/server/lib/evening-stretch/service';
import { eveningsFailed } from '../shared';

/** How many evenings, when, how long, and who picks them (ADR-268). Answers this week's. */
export async function PUT(request: NextRequest) {
  const parsed = eveningSettingsPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ code: 'INVALID_SETTINGS' }, { status: 400 });
  }
  try {
    return NextResponse.json(await saveEveningSettings(await getCurrentAthleteId(), parsed.data));
  } catch (error) {
    return eveningsFailed(error);
  }
}
