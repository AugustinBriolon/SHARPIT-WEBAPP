import { getUpcomingBusy } from '@sharpit/server/lib/integrations/google/google-sync';
import { redis } from '@sharpit/server/lib/redis';

/**
 * The athlete's busy blocks without waiting on their calendar (ADR-209). Google answered a week's
 * generation in two seconds, three times the rest of it. The last answer is kept a day: fresh for
 * ten minutes it is used as it is; older, the calendar is asked again and given `budgetMs` to
 * answer before the kept one is used. With nothing kept, or no budget, the calendar is waited for.
 */

type Busy = Awaited<ReturnType<typeof getUpcomingBusy>>;
type Kept = { at: number; days: number; busy: Busy };

export const CALENDAR_BUDGET_MS = 500;
const FRESH_MS = 10 * 60_000;
const KEPT_SECONDS = 24 * 3600;
const key = (athleteId: string) => `plan-busy:${athleteId}`;

async function asked(athleteId: string, days: number): Promise<Busy> {
  const busy = await getUpcomingBusy(athleteId, days);
  await redis
    ?.set(key(athleteId), { at: Date.now(), days, busy } satisfies Kept, { ex: KEPT_SECONDS })
    .catch(() => {});
  return busy;
}

export async function upcomingBusyWithin(
  athleteId: string,
  days: number,
  budgetMs: number | null,
  now: () => number = Date.now,
): Promise<Busy> {
  if (budgetMs === null || !redis) {
    return asked(athleteId, days);
  }
  const kept = await redis.get<Kept>(key(athleteId)).catch(() => null);
  // What was kept must reach as far ahead as what is asked.
  if (!kept || kept.days < days) {
    return asked(athleteId, days);
  }
  if (now() - kept.at < FRESH_MS) {
    return kept.busy;
  }
  const live = asked(athleteId, days);
  // A late answer is still kept for the next time; its failure is not this caller's.
  live.catch(() => {});
  const late = new Promise<Busy>((resolve) => setTimeout(() => resolve(kept.busy), budgetMs));
  return Promise.race([live.catch(() => kept.busy), late]);
}
