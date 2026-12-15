import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { prisma } from '@sharpit/db/client';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import {
  endLiveActivityQuiet,
  LIVE_ACTIVITY_KINDS,
  rememberSessionDayEnd,
} from '@sharpit/server/lib/push/live-activity-push';

const tokenField = z.preprocess(
  (val) => (typeof val === 'string' ? val.replace(/[\s<>]/g, '').toLowerCase() : val),
  z
    .string()
    .min(32)
    .max(256)
    .regex(/^[a-f0-9]+$/),
);

const registerSchema = z.union([
  z.object({
    token: tokenField,
    kind: z.enum(LIVE_ACTIVITY_KINDS),
    /** A build run from Xcode: its token belongs to the APNs sandbox. */
    debug: z.boolean().optional(),
  }),
  z.object({
    token: tokenField,
    /** The update token of one « Séance du jour » iOS started: the server ends it at `startsAt`. */
    kind: z.literal('session-day-update'),
    startsAt: z.number().int().positive(),
    debug: z.boolean().optional(),
  }),
]);

/**
 * Registers a push-to-start token of one of the app's Live Activities (ADR-182). iOS rotates
 * them: each new one is registered, the older ones of the same kind stay until APNs drops them.
 */
export async function POST(request: NextRequest) {
  const parsed = registerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Jeton invalide' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const rateLimit = await checkRateLimit(
      rateLimiters.apiGeneral,
      `live-activity-token:${athleteId}`,
    );
    if (!rateLimit.ok) {
      const limited = rateLimitJsonResponse(rateLimit);
      return NextResponse.json(limited.body, { status: limited.status });
    }
    const { token, kind, debug } = parsed.data;
    const environment = debug ? 'sandbox' : 'production';
    if (parsed.data.kind === 'session-day-update') {
      // Kept apart from the push-to-start tokens: the starts cron must never send to it.
      await rememberSessionDayEnd(token, environment, parsed.data.startsAt);
      return NextResponse.json({ apiVersion: 1, ok: true });
    }
    const existing = await prisma.liveActivityToken.findUnique({
      where: { token },
      select: { athleteId: true },
    });
    if (existing && existing.athleteId !== athleteId) {
      return NextResponse.json(
        { error: 'Ce jeton appartient déjà à un autre compte' },
        { status: 409 },
      );
    }
    const row = await prisma.liveActivityToken.upsert({
      where: { token },
      create: { athleteId, token, kind, environment },
      update: { kind, environment },
    });
    // A new device may have a session within the hour: the next cron run reads the database.
    await endLiveActivityQuiet();
    return NextResponse.json({ apiVersion: 1, ok: true, id: row.id });
  } catch (error) {
    console.error('[api/v1/push/live-activity-token] POST', error);
    return NextResponse.json({ error: 'Impossible d’enregistrer le jeton' }, { status: 500 });
  }
}

/** Notifications switched off on the iPhone: every push-to-start token of the athlete goes. */
export async function DELETE() {
  try {
    const athleteId = await getCurrentAthleteId();
    await prisma.liveActivityToken.deleteMany({ where: { athleteId } });
    return NextResponse.json({ apiVersion: 1, ok: true });
  } catch (error) {
    console.error('[api/v1/push/live-activity-token] DELETE', error);
    return NextResponse.json({ error: 'Impossible de supprimer les jetons' }, { status: 500 });
  }
}
