import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { EVENING_FOCUSES } from '@sharpit/app/lib/evening-stretch/routine';
import { eveningSettingsSchema } from '@sharpit/app/lib/evening-stretch/settings';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { changeEvening } from '@sharpit/server/lib/evening-stretch/service';
import { eveningsFailed, isDayId } from '../shared';

const changeSchema = z
  .object({
    status: z.enum(['PLANNED', 'DONE', 'REMOVED']),
    startMin: eveningSettingsSchema.shape.startMin,
    minutes: eveningSettingsSchema.shape.minutes.nullable(),
    focus: z.enum(EVENING_FOCUSES).nullable(),
  })
  .partial()
  .strict();

/** One evening put there, done, changed or taken away (ADR-268). Answers its week. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isDayId(day)) {
    return NextResponse.json({ code: 'INVALID_EVENING' }, { status: 400 });
  }
  try {
    return NextResponse.json(await changeEvening(await getCurrentAthleteId(), day, parsed.data));
  } catch (error) {
    return eveningsFailed(error);
  }
}
