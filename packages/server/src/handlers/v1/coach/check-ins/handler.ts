import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { requirePro } from '@sharpit/server/lib/access/require-pro';
import {
  checkInInputSchema,
  createCheckIn,
  listCheckIns,
  MAX_CHECK_INS,
} from '@sharpit/server/lib/coach/check-ins/check-ins';

/** The athlete's scheduled check-ins (ADR-164). Reading them is free; writing one is Pro. */
export async function GET() {
  try {
    const athleteId = await getCurrentAthleteId();
    return NextResponse.json({ apiVersion: 1, checkIns: await listCheckIns(athleteId) });
  } catch (error) {
    console.error('[api/v1/coach/check-ins]', error);
    return NextResponse.json({ error: 'Impossible de lire tes points de suivi' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const parsed = checkInInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Consigne ou moment manquant' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const refused = await requirePro(athleteId);
    if (refused) {
      return refused;
    }
    const checkIn = await createCheckIn(athleteId, parsed.data);
    if (!checkIn) {
      return NextResponse.json(
        { error: `${MAX_CHECK_INS} points de suivi au plus` },
        { status: 422 },
      );
    }
    return NextResponse.json({ apiVersion: 1, checkIn }, { status: 201 });
  } catch (error) {
    console.error('[api/v1/coach/check-ins]', error);
    return NextResponse.json({ error: 'Impossible d’enregistrer ce point' }, { status: 500 });
  }
}
