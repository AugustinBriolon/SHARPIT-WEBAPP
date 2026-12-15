import { DEMO_CLERK_USER_ID } from '@sharpit/app/lib/demo/demo-session';
import {
  FUNNEL_COHORT_DAYS,
  summarizeFunnel,
  type FunnelAthlete,
  type ProductFunnel,
} from '@sharpit/app/lib/admin/product-funnel';
import { prisma } from '@sharpit/db/client';
import { GUEST_ID_PREFIX } from '@sharpit/server/lib/auth/guest-token';

export {
  FUNNEL_COHORT_DAYS,
  formatFunnelSection,
  type ProductFunnel,
} from '@sharpit/app/lib/admin/product-funnel';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Athletes who signed up in the cohort window, demo and deleted accounts aside. */
export async function loadProductFunnel(now = new Date()): Promise<ProductFunnel> {
  const since = new Date(now.getTime() - FUNNEL_COHORT_DAYS * DAY_MS);
  const profiles = await prisma.athleteProfile.findMany({
    where: { deletedAt: null, clerkUserId: { not: DEMO_CLERK_USER_ID }, createdAt: { gte: since } },
    select: {
      id: true,
      clerkUserId: true,
      createdAt: true,
      onboardingCompletedAt: true,
      productEvents: { select: { name: true, createdAt: true } },
      _count: { select: { activities: true, plannedSessions: true } },
    },
  });
  const athletes = profiles.map((p): FunnelAthlete => {
    const named = (name: string) => p.productEvents.filter((e) => e.name === name);
    return {
      signedUpAt: p.createdAt,
      accountCreated: !p.clerkUserId.startsWith(GUEST_ID_PREFIX),
      onboarded: p.onboardingCompletedAt !== null,
      activitySynced: p._count.activities > 0,
      planAdded: named('plan_week_added').length > 0 || p._count.plannedSessions > 0,
      paywallViewed: named('paywall_viewed').length > 0,
      subscribed: named('subscription_started').length > 0,
      openedOnDays: named('app_opened').map((e) =>
        Math.floor((e.createdAt.getTime() - p.createdAt.getTime()) / DAY_MS),
      ),
    };
  });
  return summarizeFunnel(athletes, now);
}
