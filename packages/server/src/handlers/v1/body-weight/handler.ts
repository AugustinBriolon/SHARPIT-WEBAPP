import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@sharpit/db/client';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { athleteHasHealthDataConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';

const bodySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weightKg: z.number().min(20).max(400),
});

/**
 * A weight the athlete typed, for one calendar day. It lands on that day's `DailyHealth` row —
 * what the body and health readers fall back to when no scale has a reading — and replaces the
 * day's figure: the athlete said it. No observation is ingested: the Core reads no weight.
 */
export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Poids invalide' }, { status: 400 });
  }

  try {
    const athleteId = await getCurrentAthleteId();
    if (!(await athleteHasHealthDataConsent(athleteId))) {
      return NextResponse.json({ error: 'Consentement santé requis' }, { status: 403 });
    }
    const rateLimit = await checkRateLimit(rateLimiters.bodyWeight, athleteId);
    if (!rateLimit.ok) {
      const limited = rateLimitJsonResponse(rateLimit);
      return NextResponse.json(limited.body, { status: limited.status });
    }

    const { weightKg } = parsed.data;
    // DailyHealth dates are UTC midnights of the calendar day.
    const date = new Date(`${parsed.data.date}T00:00:00.000Z`);
    await prisma.dailyHealth.upsert({
      where: { athleteId_date: { athleteId, date } },
      create: { athleteId, date, weightKg },
      update: { weightKg },
    });
    return NextResponse.json({ apiVersion: 1, weightKg });
  } catch (error) {
    console.error('[api/v1/body-weight]', error);
    return NextResponse.json({ error: 'Enregistrement du poids impossible' }, { status: 500 });
  }
}
