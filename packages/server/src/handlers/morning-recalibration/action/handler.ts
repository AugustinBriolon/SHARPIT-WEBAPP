import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { answerMorningRecalibration } from '@sharpit/server/lib/morning-recalibration/service';

const decisionId = z.string().min(1);
const schema = z.discriminatedUnion('action', [
  z.object({
    decisionId,
    action: z.literal('accept'),
    durationMin: z.number().int().positive().optional(),
  }),
  z.object({ decisionId, action: z.literal('reject') }),
  z.object({ decisionId, action: z.literal('undo') }),
]);

export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Données invalides' }, { status: 400 });
    }
    const { decisionId: id, ...answer } = parsed.data;
    const result = await answerMorningRecalibration(await getCurrentAthleteId(), id, answer);
    return result.ok
      ? NextResponse.json(result)
      : NextResponse.json({ error: result.error }, { status: 422 });
  } catch (error) {
    console.error('[morning-recalibration/action]', error);
    return NextResponse.json({ error: 'Action impossible' }, { status: 500 });
  }
}
