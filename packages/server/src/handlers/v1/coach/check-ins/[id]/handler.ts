import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  checkInPatchSchema,
  deleteCheckIn,
  updateCheckIn,
} from '@sharpit/server/lib/coach/check-ins/check-ins';

type RouteContext = { params: Promise<{ id: string }> };

/** Changes one check-in, or pauses it (`active: false`). */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const parsed = checkInPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Modification invalide' }, { status: 400 });
  }
  try {
    const { id } = await context.params;
    const checkIn = await updateCheckIn(await getCurrentAthleteId(), id, parsed.data);
    if (!checkIn) {
      return NextResponse.json({ error: 'Point introuvable' }, { status: 404 });
    }
    return NextResponse.json({ apiVersion: 1, checkIn });
  } catch (error) {
    console.error('[api/v1/coach/check-ins/[id]]', error);
    return NextResponse.json({ error: 'Impossible de modifier ce point' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!(await deleteCheckIn(await getCurrentAthleteId(), id))) {
      return NextResponse.json({ error: 'Point introuvable' }, { status: 404 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[api/v1/coach/check-ins/[id]]', error);
    return NextResponse.json({ error: 'Impossible de supprimer ce point' }, { status: 500 });
  }
}
