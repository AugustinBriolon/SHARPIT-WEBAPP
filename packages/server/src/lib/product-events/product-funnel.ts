import { DEMO_CLERK_USER_ID } from '@sharpit/app/lib/demo/demo-session';
import { prisma } from '@sharpit/db/client';

/** Sign-ups this far back make the cohort: long enough for a day-30 return to show. */
export const FUNNEL_COHORT_DAYS = 56;
const DAY_MS = 24 * 60 * 60 * 1000;

export type FunnelAthlete = {
  signedUpAt: Date;
  onboarded: boolean;
  activitySynced: boolean;
  planAdded: boolean;
  paywallViewed: boolean;
  subscribed: boolean;
  /** Days after sign-up on which the app was opened (0 = sign-up day). */
  openedOnDays: number[];
};

export type Retention = { returned: number; eligible: number };

export type ProductFunnel = {
  signedUp: number;
  onboarded: number;
  activitySynced: number;
  planAdded: number;
  paywallViewed: number;
  subscribed: number;
  day7: Retention;
  day30: Retention;
};

/** Came back in the week starting `day` after sign-up — among those signed up long enough ago. */
function retention(athletes: readonly FunnelAthlete[], day: number, now: Date): Retention {
  const eligible = athletes.filter(
    (a) => now.getTime() - a.signedUpAt.getTime() >= (day + 7) * DAY_MS,
  );
  return {
    eligible: eligible.length,
    returned: eligible.filter((a) => a.openedOnDays.some((d) => d >= day && d < day + 7)).length,
  };
}

export function summarizeFunnel(athletes: readonly FunnelAthlete[], now: Date): ProductFunnel {
  const count = (key: keyof FunnelAthlete) => athletes.filter((a) => a[key] === true).length;
  return {
    signedUp: athletes.length,
    onboarded: count('onboarded'),
    activitySynced: count('activitySynced'),
    planAdded: count('planAdded'),
    paywallViewed: count('paywallViewed'),
    subscribed: count('subscribed'),
    day7: retention(athletes, 7, now),
    day30: retention(athletes, 30, now),
  };
}

export function formatFunnelSection(funnel: ProductFunnel): string {
  const step = (label: string, n: number) =>
    `- ${label} : ${n}${funnel.signedUp > 0 ? ` (${Math.round((n / funnel.signedUp) * 100)} %)` : ''}`;
  const back = (label: string, r: Retention) =>
    `- ${label} : ${r.eligible === 0 ? '— (personne n’a encore le recul)' : `${r.returned}/${r.eligible}`}`;
  return [
    `Parcours des inscrits des ${FUNNEL_COHORT_DAYS} derniers jours :`,
    step('inscrits', funnel.signedUp),
    step('onboarding fini', funnel.onboarded),
    step('1re activité synchronisée', funnel.activitySynced),
    step('semaine de plan ajoutée', funnel.planAdded),
    step('paywall vu', funnel.paywallViewed),
    step('abonnement démarré', funnel.subscribed),
    back('revenus à J7', funnel.day7),
    back('revenus à J30', funnel.day30),
  ].join('\n');
}

/** Athletes who signed up in the cohort window, demo and deleted accounts aside. */
export async function loadProductFunnel(now = new Date()): Promise<ProductFunnel> {
  const since = new Date(now.getTime() - FUNNEL_COHORT_DAYS * DAY_MS);
  const profiles = await prisma.athleteProfile.findMany({
    where: { deletedAt: null, clerkUserId: { not: DEMO_CLERK_USER_ID }, createdAt: { gte: since } },
    select: {
      id: true,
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
