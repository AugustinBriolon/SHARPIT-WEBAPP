import { NextRequest, NextResponse } from 'next/server';
import { isCoachConfigured } from '@sharpit/server/lib/ai';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import { hasProAccess } from '@sharpit/app/lib/access/tier';
import { getAthleteProfile } from '@sharpit/server/lib/queries';
import {
  generateAndStoreWeeklyReview,
  getComputedWeeklyReview,
  getLatestWeeklyReview,
  getWeeklyReview,
  type ComputedReviewReason,
} from '@sharpit/server/lib/coach/weekly-review';
import {
  athleteHasAiProcessingConsent,
  requireAiProcessingConsent,
} from '@sharpit/server/lib/privacy/consent-store';
import { loadReviewWeek } from '@sharpit/server/lib/coach/review-week';
import { todayTrainingDayIdForAthlete } from '@sharpit/server/lib/journal/wellness-checkin';
import { withCoachTrace } from '@sharpit/server/lib/ai/coach-trace';

/** A real day written `yyyy-MM-dd`. */
const isDay = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** Parse un paramètre `date` "yyyy-MM-dd" en Date locale (défaut : aujourd'hui). */
function parseDate(value: string | null): Date {
  if (!value) {
    return new Date();
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) {
    return new Date();
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Le bilan hebdo est un gate Pro — vérifié ici indépendamment de la page,
 * qui n'est qu'une des façons d'atteindre cette route. */
async function requireProAthlete(): Promise<string | NextResponse> {
  const athleteId = await getCurrentAthleteId();
  const profile = await getAthleteProfile(athleteId);
  if (!hasProAccess(profile?.tier ?? 'FREE')) {
    return NextResponse.json({ error: 'Fonctionnalité Pro' }, { status: 403 });
  }
  return athleteId;
}

/** Why the coach writes no review for this athlete, or null when it may. */
async function whyNoWrittenReview(athleteId: string): Promise<ComputedReviewReason | null> {
  const profile = await getAthleteProfile(athleteId);
  if (!hasProAccess(profile?.tier ?? 'FREE')) {
    return 'pro';
  }
  return (await athleteHasAiProcessingConsent(athleteId)) ? null : 'consent';
}

type Review = { weekStart: Date | string } | null;

/**
 * The week the page draws (ADR-266), beside the review: that of the review, else the one asked for,
 * else the last one over. A week that cannot be read never costs the review its text.
 */
async function weekOf(athleteId: string, review: Review, asked: string | null) {
  try {
    const today = await todayTrainingDayIdForAthlete(athleteId);
    const lastOver = new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10);
    const day = review ? new Date(review.weekStart).toISOString().slice(0, 10) : asked;
    return await loadReviewWeek(athleteId, day ?? lastOver, today);
  } catch (error) {
    console.error('[coach/weekly-review] week', { name: (error as Error)?.name });
    return null;
  }
}

export async function GET(request: NextRequest) {
  // Read search params before try so Cache Components prerender interrupts propagate.
  const latest = request.nextUrl.searchParams.get('latest') === '1';
  const asked = request.nextUrl.searchParams.get('date');
  const date = parseDate(asked);
  const answer = async (athleteId: string, review: Review) =>
    NextResponse.json({
      review,
      week: await weekOf(athleteId, review, latest || !isDay(asked) ? null : asked),
    });

  try {
    const athleteId = await getCurrentAthleteId();
    const reason = await whyNoWrittenReview(athleteId);
    // A Free athlete reads the week's figures without the text (ADR-196).
    if (reason === 'pro') {
      return await answer(
        athleteId,
        await getComputedWeeklyReview(athleteId, latest ? new Date() : date, reason),
      );
    }
    const review = latest
      ? await getLatestWeeklyReview(athleteId)
      : await getWeeklyReview(athleteId, date);
    // Without the AI consent no new text is written: the figures stand in for a missing week.
    if (!review && reason === 'consent') {
      return await answer(
        athleteId,
        await getComputedWeeklyReview(athleteId, latest ? new Date() : date, reason),
      );
    }
    return await answer(athleteId, review ?? null);
  } catch (error) {
    console.error('[coach/weekly-review] GET', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isCoachConfigured()) {
    return NextResponse.json(
      { error: 'Coach IA non configuré. Ajoute AI_GATEWAY_API_KEY dans .env.' },
      { status: 503 },
    );
  }
  try {
    const body = await request.json().catch(() => ({}));
    const date = parseDate((body as { date?: string }).date ?? null);
    const athleteId = await requireProAthlete();
    if (athleteId instanceof NextResponse) {
      return athleteId;
    }
    const aiBlocked = await requireAiProcessingConsent(athleteId);
    if (aiBlocked) {
      return aiBlocked;
    }
    // Depuis l'app, on veut la rétro de la semaine EN COURS (current: true).
    const rateLimit = await checkRateLimit(rateLimiters.coachReview, athleteId, {
      failClosed: true,
    });
    if (!rateLimit.ok) {
      const limited = rateLimitJsonResponse(rateLimit);
      return NextResponse.json(limited.body, {
        status: limited.status,
      });
    }
    const review = await withCoachTrace(
      { traceName: 'coach-weekly-review', athleteId, tags: ['weekly-review'] },
      () => generateAndStoreWeeklyReview(athleteId, date, { current: true }),
    );
    return NextResponse.json({ review });
  } catch (error) {
    console.error('[coach/weekly-review] POST', error);
    const message = error instanceof Error ? error.message : 'Génération impossible';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
