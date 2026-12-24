import { prisma } from '@sharpit/db/client';
import { garminHealthWrite } from '@sharpit/server/lib/integrations/garmin/garmin-health-policy';
import { loadResolvedSourcePrefs } from '@sharpit/server/lib/integrations/source-prefs-store';

/**
 * The heart through a day (ADR-223): a mean every ten minutes of the athlete's own clock, from
 * midnight. 0 where the watch read nothing.
 */
export const DAY_HEART_SLOT_MINUTES = 10;
const SLOTS = (24 * 60) / DAY_HEART_SLOT_MINUTES;

/** Garmin's samples, keyed by seconds after the day's start, as ten-minute means; null without any. */
export function dayHeartFromSamples(samples: unknown): number[] | null {
  if (!samples || typeof samples !== 'object') {
    return null;
  }
  const sums = Array.from({ length: SLOTS }, () => ({ total: 0, count: 0 }));
  for (const [offset, bpm] of Object.entries(samples)) {
    const slot = sums[Math.floor(Number(offset) / (DAY_HEART_SLOT_MINUTES * 60))];
    if (slot && typeof bpm === 'number' && bpm > 0 && bpm < 255) {
      slot.total += bpm;
      slot.count += 1;
    }
  }
  if (sums.every((slot) => slot.count === 0)) {
    return null;
  }
  return sums.map((slot) => (slot.count > 0 ? Math.round(slot.total / slot.count) : 0));
}

/** Keeps the day as last pushed, unless the athlete turned Garmin off as a health source. */
export async function writeGarminDayHeart(
  athleteId: string,
  day: string,
  samples: unknown,
): Promise<void> {
  const bpm = dayHeartFromSamples(samples);
  if (!bpm || garminHealthWrite(await loadResolvedSourcePrefs(athleteId)) === 'off') {
    return;
  }
  const date = new Date(`${day}T00:00:00.000Z`);
  await prisma.dayHeart.upsert({
    where: { athleteId_date: { athleteId, date } },
    create: { athleteId, date, bpm },
    update: { bpm },
  });
}

export async function loadDayHeart(athleteId: string, day: string): Promise<(number | null)[]> {
  const row = await prisma.dayHeart.findUnique({
    where: { athleteId_date: { athleteId, date: new Date(`${day}T00:00:00.000Z`) } },
    select: { bpm: true },
  });
  return (row?.bpm ?? []).map((bpm) => (bpm > 0 ? bpm : null));
}
