/** The sign-up funnel (ADR-186), pure: read by the weekly beta report and by /admin. */

/** Sign-ups this far back make the cohort: long enough for a day-30 return to show. */
export const FUNNEL_COHORT_DAYS = 56;
const DAY_MS = 24 * 60 * 60 * 1000;

export type FunnelAthlete = {
  signedUpAt: Date;
  /** A real account, not a guest still writing its first week before signing up (ADR-190). */
  accountCreated: boolean;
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
  /** Every profile started in the window, guests included. */
  signedUp: number;
  accountCreated: number;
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
    accountCreated: count('accountCreated'),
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
    step('profils démarrés, invités compris', funnel.signedUp),
    step('compte créé', funnel.accountCreated),
    step('onboarding fini', funnel.onboarded),
    step('1re activité synchronisée', funnel.activitySynced),
    step('semaine de plan ajoutée', funnel.planAdded),
    step('paywall vu', funnel.paywallViewed),
    step('abonnement démarré', funnel.subscribed),
    back('revenus à J7', funnel.day7),
    back('revenus à J30', funnel.day30),
  ].join('\n');
}

/** `GET /api/web/admin-funnel`: the funnel and the window it was read over. */
export type AdminFunnel = ProductFunnel & { cohortDays: number };
