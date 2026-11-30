import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  coachAnswerFeedbackSchema,
  recordCoachAnswerFeedback,
} from '@sharpit/server/lib/coach/feedback/answer-feedback';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';

/** « Pas utile » on one coach answer, with why (ADR-161). */
export async function POST(request: NextRequest) {
  const parsed = coachAnswerFeedbackSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Réponse ou raison manquante' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const rateLimit = await checkRateLimit(rateLimiters.feedback, athleteId);
    if (!rateLimit.ok) {
      const limited = rateLimitJsonResponse(rateLimit);
      return NextResponse.json(limited.body, { status: limited.status });
    }
    const saved = await recordCoachAnswerFeedback(athleteId, parsed.data);
    if (!saved) {
      return NextResponse.json({ error: 'Réponse introuvable' }, { status: 404 });
    }
    return NextResponse.json({ apiVersion: 1, id: saved.id }, { status: 201 });
  } catch (error) {
    console.error('[api/v1/coach/answer-feedback]', error);
    return NextResponse.json({ error: 'Envoi impossible' }, { status: 500 });
  }
}
