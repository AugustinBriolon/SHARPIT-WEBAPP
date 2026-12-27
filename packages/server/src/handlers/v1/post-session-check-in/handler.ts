import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import {
  PostSessionAnswerError,
  postSessionStatus,
  recordPostSessionAnswer,
} from '@sharpit/server/lib/post-session/post-session-check-in-service';

/**
 * The question asked after a session and the answer the athlete gives from the notification or
 * the activity screen (ADR-153). Both return the same status: the question still owed, and the
 * focus « Ajuster le planning » opens with when the answers call for adapting now.
 */

const answerSchema = z
  .object({
    activityId: z.string().min(1),
    kind: z.enum(['pain', 'feeling', 'health']),
    noteId: z.string().min(1).optional(),
    groundKey: z.string().min(1).optional(),
    answer: z.string().min(1).optional(),
    /** The morning sheet's reading, 0–10, for a pain (ADR-181). */
    severity: z.number().int().min(0).max(10).optional(),
  })
  .refine(
    (body) => body.answer !== undefined || (body.kind === 'pain' && body.severity !== undefined),
  );

function log(error: unknown) {
  console.error('[api/v1/post-session-check-in]', { ok: false, hasError: Boolean(error) });
}

export async function GET(request: NextRequest) {
  const activityId = new URL(request.url).searchParams.get('activityId');
  if (!activityId) {
    return NextResponse.json({ code: 'MISSING_ACTIVITY' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const status = await postSessionStatus(athleteId, activityId, currentLocale());
    if (!status) {
      return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
    }
    return NextResponse.json({ apiVersion: 1, ...status });
  } catch (error) {
    log(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const parsed = answerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ code: 'INVALID_ANSWER' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const status = await recordPostSessionAnswer(athleteId, parsed.data, currentLocale());
    return NextResponse.json({ apiVersion: 1, ...status });
  } catch (error) {
    if (error instanceof PostSessionAnswerError) {
      return NextResponse.json(
        { code: error.status === 404 ? 'NOT_FOUND' : 'INVALID_ANSWER' },
        { status: error.status },
      );
    }
    log(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
