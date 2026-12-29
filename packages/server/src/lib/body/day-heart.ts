import { estimateDayBattery } from '@sharpit/core/inference/day-battery/model';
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

type Slots = (number | null)[];
/** `garmin` as the watch measured it, `sharpit` as read from the heart (ADR-246). */
export type DayCurves = {
  bpm: Slots;
  battery: Slots;
  batterySource: 'garmin' | 'sharpit' | null;
};

const read = (slots: number[] = []): Slots => slots.map((value) => (value > 0 ? value : null));
const DAY_MS = 24 * 60 * 60 * 1000;
/** Days read before the one asked for, so that its first level does not come from nowhere. */
const LEAD_DAYS = 2;
const DEFAULT_MAX_HR = 190;

/** The battery SHARPIT reads from the heart, for a day Garmin sent none. */
async function estimateBattery(athleteId: string, date: Date): Promise<Slots> {
  const from = new Date(date.getTime() - LEAD_DAYS * DAY_MS);
  // The night after the day tells when its evening ended.
  const to = new Date(date.getTime() + DAY_MS);
  const [hearts, healths, profile] = await Promise.all([
    prisma.dayHeart.findMany({ where: { athleteId, date: { gte: from, lte: date } } }),
    prisma.dailyHealth.findMany({
      where: { athleteId, date: { gte: from, lte: to } },
      select: { date: true, restingHr: true, sleepBedtimeMin: true, sleepWakeMin: true },
    }),
    prisma.athleteProfile.findUnique({ where: { id: athleteId }, select: { maxHr: true } }),
  ]);
  const days = Array.from({ length: LEAD_DAYS + 1 }, (_, index) => {
    const time = from.getTime() + index * DAY_MS;
    const heart = hearts.find((row) => row.date.getTime() === time);
    const health = healths.find((row) => row.date.getTime() === time);
    return {
      bpm: heart?.bpm ?? [],
      battery: heart?.battery ?? [],
      restingHr: health?.restingHr ?? null,
      bedtimeMin: health?.sleepBedtimeMin ?? null,
      wakeMin: health?.sleepWakeMin ?? null,
    };
  });
  const nightAfter = healths.find((row) => row.date.getTime() === to.getTime());
  return estimateDayBattery(days, profile?.maxHr ?? DEFAULT_MAX_HR, nightAfter?.sleepBedtimeMin);
}

export async function loadDayCurves(athleteId: string, day: string): Promise<DayCurves> {
  const date = new Date(`${day}T00:00:00.000Z`);
  const row = await prisma.dayHeart.findUnique({
    where: { athleteId_date: { athleteId, date } },
    select: { bpm: true, battery: true },
  });
  const bpm = read(row?.bpm);
  const measured = read(row?.battery);
  if (measured.some((level) => level !== null)) {
    return { bpm, battery: measured, batterySource: 'garmin' };
  }
  // The heart is worth showing even when the battery cannot be read from it.
  const battery = row
    ? await estimateBattery(athleteId, date).catch((error: unknown) => {
        console.error('[day-heart] battery', { name: (error as Error)?.name });
        return [];
      })
    : [];
  return { bpm, battery, batterySource: battery.length > 0 ? 'sharpit' : null };
}

/** The most the watch's battery held that day: what the night gave, whatever the evening spent. */
export async function loadDayBatteryPeak(athleteId: string, day: string): Promise<number | null> {
  const row = await prisma.dayHeart.findUnique({
    where: { athleteId_date: { athleteId, date: new Date(`${day}T00:00:00.000Z`) } },
    select: { battery: true },
  });
  return Math.max(0, ...(row?.battery ?? [])) || null;
}
