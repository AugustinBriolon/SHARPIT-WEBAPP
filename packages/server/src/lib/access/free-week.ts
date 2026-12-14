import { prisma } from '@sharpit/db/client';

/** A Free athlete keeps one week the coach wrote every thirty days (ADR-193). */
export const FREE_WEEK_EVERY_DAYS = 30;

const DAY_MS = 86_400_000;

/** When the next free week opens; null when one is open now. */
export function nextFreeWeekAt(usedAt: Date | null, now: Date = new Date()): Date | null {
  if (!usedAt) {
    return null;
  }
  const next = new Date(usedAt.getTime() + FREE_WEEK_EVERY_DAYS * DAY_MS);
  return next > now ? next : null;
}

export type FreeWeekClaim = { ok: true; previous: Date | null } | { ok: false; nextAt: Date };

/**
 * Takes the athlete's free week. The write is conditional on the week still being open, so of
 * two requests sent together only one keeps a week.
 */
export async function claimFreeWeek(
  athleteId: string,
  now: Date = new Date(),
): Promise<FreeWeekClaim> {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: { freeWeekUsedAt: true },
  });
  const previous = profile?.freeWeekUsedAt ?? null;
  const cutoff = new Date(now.getTime() - FREE_WEEK_EVERY_DAYS * DAY_MS);
  const taken = await prisma.athleteProfile.updateMany({
    where: { id: athleteId, OR: [{ freeWeekUsedAt: null }, { freeWeekUsedAt: { lte: cutoff } }] },
    data: { freeWeekUsedAt: now },
  });
  if (taken.count === 1) {
    return { ok: true, previous };
  }
  return { ok: false, nextAt: nextFreeWeekAt(previous ?? now, now) ?? now };
}

/** Gives the free week back when the week it paid for was not stored after all. */
export async function releaseFreeWeek(athleteId: string, previous: Date | null): Promise<void> {
  await prisma.athleteProfile.updateMany({
    where: { id: athleteId },
    data: { freeWeekUsedAt: previous },
  });
}
