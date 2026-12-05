import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  clientProductEventSchema,
  recordClientProductEvent,
} from '@sharpit/server/lib/product-events/product-events';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';

/** A journey step only the phone sees — the app opened, the paywall shown (ADR-186). */
export async function POST(request: NextRequest) {
  const parsed = clientProductEventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Événement inconnu' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const rateLimit = await checkRateLimit(rateLimiters.productEvents, athleteId);
    if (!rateLimit.ok) {
      const limited = rateLimitJsonResponse(rateLimit);
      return NextResponse.json(limited.body, { status: limited.status });
    }
    await recordClientProductEvent(athleteId, parsed.data);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[api/v1/product-events]', error);
    return NextResponse.json({ error: 'Événement non enregistré' }, { status: 500 });
  }
}
