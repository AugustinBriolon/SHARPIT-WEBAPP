/** DAY BATTERY — reads what the Core's model needs of a day and the ones before it (ADR-246). */

import { estimateDayBattery } from '@sharpit/core/inference/day-battery/model';
import { prisma } from '@sharpit/db/client';

const DAY_MS = 24 * 60 * 60 * 1000;

export type BatteryHeart = { date: Date; bpm: number[]; battery: number[] };
export type BatteryNight = {
  date: Date;
  restingHr: number | null;
  sleepBedtimeMin: number | null;
  sleepWakeMin: number | null;
};

/** Days read before the one asked for, so that its first level does not come from nowhere. */
const LEAD_DAYS = 2;
const DEFAULT_MAX_HR = 190;

/** The day's battery out of rows already read: the day, the ones before it, and the night after. */
export function batteryOfDay(
  date: Date,
  hearts: readonly BatteryHeart[],
  nights: readonly BatteryNight[],
  maxHr: number | null,
): (number | null)[] {
  const from = date.getTime() - LEAD_DAYS * DAY_MS;
  const days = Array.from({ length: LEAD_DAYS + 1 }, (_, index) => {
    const time = from + index * DAY_MS;
    const heart = hearts.find((row) => row.date.getTime() === time);
    const night = nights.find((row) => row.date.getTime() === time);
    return {
      bpm: heart?.bpm ?? [],
      battery: heart?.battery ?? [],
      restingHr: night?.restingHr ?? null,
      bedtimeMin: night?.sleepBedtimeMin ?? null,
      wakeMin: night?.sleepWakeMin ?? null,
    };
  });
  const nightAfter = nights.find((row) => row.date.getTime() === date.getTime() + DAY_MS);
  return estimateDayBattery(days, maxHr ?? DEFAULT_MAX_HR, nightAfter?.sleepBedtimeMin);
}

/** The battery SHARPIT reads from the heart, for a day Garmin sent none. */
export async function estimateBatteryOfDay(
  athleteId: string,
  date: Date,
): Promise<(number | null)[]> {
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
  return batteryOfDay(date, hearts, healths, profile?.maxHr ?? null);
}
