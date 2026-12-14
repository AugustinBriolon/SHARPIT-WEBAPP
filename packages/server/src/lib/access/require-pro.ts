import { NextResponse } from 'next/server';
import { hasProAccess } from '@sharpit/app/lib/access/tier';
import { prisma } from '@sharpit/db/client';
import { nextFreeWeekAt } from './free-week';

/** The refusal every Pro-only route answers with; the app and the web key their teaser on it. */
export const PRO_REQUIRED = 'pro_required';

export type RequireProOptions = {
  /**
   * The first week of the onboarding is generated before the paywall (ADR-097): a Free athlete
   * whose wizard is not finished may ask for it. The rolling coach budget still caps the retries.
   */
  allowOnboardingPreview?: boolean;
  /**
   * A Free athlete may ask for a week while their free week of the month is open (ADR-193). It is
   * spent when the week is kept (`/coach/plan/insert`), not when it is written; the refusal says
   * when the next one opens.
   */
  allowFreeWeek?: boolean;
};

/** The body of a `pro_required` refusal, with the day the next free week opens when it is known. */
export function proRequiredBody(nextFreeWeek: Date | null = null) {
  return nextFreeWeek
    ? { error: PRO_REQUIRED, nextFreeWeekAt: nextFreeWeek.toISOString() }
    : { error: PRO_REQUIRED };
}

/**
 * 403 `pro_required` when the athlete is not Pro, `null` otherwise. Coaching is Pro-only
 * (ADR-097), so a route calls this before any model work.
 */
export async function requirePro(
  athleteId: string,
  { allowOnboardingPreview = false, allowFreeWeek = false }: RequireProOptions = {},
): Promise<NextResponse | null> {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: { tier: true, onboardingCompletedAt: true, freeWeekUsedAt: true },
  });
  if (hasProAccess(profile?.tier ?? 'FREE')) {
    return null;
  }
  if (allowOnboardingPreview && profile && profile.onboardingCompletedAt === null) {
    return null;
  }
  if (!allowFreeWeek || !profile) {
    return NextResponse.json(proRequiredBody(), { status: 403 });
  }
  const nextFreeWeek = nextFreeWeekAt(profile.freeWeekUsedAt);
  return nextFreeWeek ? NextResponse.json(proRequiredBody(nextFreeWeek), { status: 403 }) : null;
}
