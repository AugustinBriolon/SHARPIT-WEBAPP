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
function daySlots(samples: unknown, ceiling: number): number[] | null {
  if (!samples || typeof samples !== 'object') {
    return null;
  }
  const sums = Array.from({ length: SLOTS }, () => ({ total: 0, count: 0 }));
  for (const [offset, value] of Object.entries(samples)) {
    const slot = sums[Math.floor(Number(offset) / (DAY_HEART_SLOT_MINUTES * 60))];
    if (slot && typeof value === 'number' && value > 0 && value <= ceiling) {
      slot.total += value;
      slot.count += 1;
    }
  }
  if (sums.every((slot) => slot.count === 0)) {
    return null;
  }
  return sums.map((slot) => (slot.count > 0 ? Math.round(slot.total / slot.count) : 0));
}

/** 255 is the watch's « no reading ». */
export const dayHeartFromSamples = (samples: unknown) => daySlots(samples, 254);
export const dayBatteryFromSamples = (samples: unknown) => daySlots(samples, 100);

/** Keeps the day as last pushed, unless the athlete turned Garmin off as a health source. */
async function writeGarminDay(
  athleteId: string,
  day: string,
  data: { bpm: number[] } | { battery: number[] },
): Promise<void> {
  if (garminHealthWrite(await loadResolvedSourcePrefs(athleteId)) === 'off') {
    return;
  }
  const date = new Date(`${day}T00:00:00.000Z`);
  await prisma.dayHeart.upsert({
    where: { athleteId_date: { athleteId, date } },
    create: { athleteId, date, ...data },
    update: data,
  });
}

export async function writeGarminDayHeart(athleteId: string, day: string, samples: unknown) {
  const bpm = dayHeartFromSamples(samples);
  if (bpm) {
    await writeGarminDay(athleteId, day, { bpm });
  }
}

/** The Body Battery through the day, beside the heart (ADR-244). */
export async function writeGarminDayBattery(athleteId: string, day: string, samples: unknown) {
  const battery = dayBatteryFromSamples(samples);
  if (battery) {
    await writeGarminDay(athleteId, day, { battery });
  }
}

export type DayCurves = { bpm: (number | null)[]; battery: (number | null)[] };

export async function loadDayCurves(athleteId: string, day: string): Promise<DayCurves> {
  const row = await prisma.dayHeart.findUnique({
    where: { athleteId_date: { athleteId, date: new Date(`${day}T00:00:00.000Z`) } },
    select: { bpm: true, battery: true },
  });
  const read = (slots: number[] = []) => slots.map((value) => (value > 0 ? value : null));
  return { bpm: read(row?.bpm), battery: read(row?.battery) };
}

/** The most the battery held that day: what the night gave, whatever the evening has spent. */
export async function loadDayBatteryPeak(athleteId: string, day: string): Promise<number | null> {
  const { battery } = await loadDayCurves(athleteId, day);
  return battery.reduce<number | null>((top, v) => (v !== null && v > (top ?? 0) ? v : top), null);
}
