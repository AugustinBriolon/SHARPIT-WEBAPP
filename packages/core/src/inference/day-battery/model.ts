/**
 * The battery of a day read from the heart (ADR-246), for the days Garmin sends no Body Battery.
 *
 * Asleep it fills, faster the closer the heart is to its resting rate; awake it empties with the
 * share of the heart-rate reserve in use, and holds while the heart rests. A level carries from one
 * day to the next. The rates were fitted on one athlete's heart against the evening levels their
 * watch used to give for the same stress and sleep.
 * shortcut: rates fitted on one athlete, refit once days hold both curves.
 */

const SLOT_MINUTES = 10;
const FLOOR = 5;
const CEILING = 100;
/** Points an hour. */
const CHARGE = 10;
const DRAIN_AWAKE = 2.5;
const DRAIN_EFFORT = 20;
const DRAIN_CURVE = 1.5;
/** Shares of the heart-rate reserve. */
const RESTING_SHARE = 0.03;
const UNREAD_SHARE = 0.1;
const RESTLESS_FACTOR = 6;
/** Where the first day begins, when nothing says how the one before ended. */
const START_LEVEL = 25;
/** A night the watch has not told yet: a calm heart at these hours is taken for sleep. */
const NIGHT = { to: 7 * 60, share: 0.15 };
const NOON = 12 * 60;

export type DayBatteryInput = {
  /** Ten-minute means from midnight, 0 where nothing was read. */
  bpm: readonly number[];
  /** Garmin's own levels on the same slots when it sent them, else empty. */
  battery: readonly number[];
  restingHr: number | null;
  /** Minutes after midnight; from noon on, the evening before. */
  bedtimeMin: number | null;
  wakeMin: number | null;
};

const lastRead = (slots: readonly number[]) => slots.findLastIndex((value) => value > 0);

function isAsleep(
  minute: number,
  share: number,
  day: DayBatteryInput,
  nextBedtimeMin: number | null | undefined,
): boolean {
  if (nextBedtimeMin && nextBedtimeMin >= NOON && minute >= nextBedtimeMin) {
    return true;
  }
  if (day.wakeMin !== null && day.bedtimeMin !== null) {
    return minute < day.wakeMin && (day.bedtimeMin >= NOON || minute >= day.bedtimeMin);
  }
  return minute < NIGHT.to && share < NIGHT.share;
}

function hourlyChange(share: number, asleep: boolean): number {
  if (asleep) {
    return CHARGE * Math.max(0, 1 - RESTLESS_FACTOR * share);
  }
  return share > RESTING_SHARE ? -(DRAIN_AWAKE + DRAIN_EFFORT * share ** DRAIN_CURVE) : 0;
}

/**
 * The levels of the last of `days` (consecutive, oldest first), null after the last heart read.
 * Empty when that day has no heart, or no resting rate is known.
 */
export function estimateDayBattery(
  days: readonly DayBatteryInput[],
  maxHr: number,
  /** The bedtime of the night after the last day, once known. */
  nightAfter?: number | null,
): (number | null)[] {
  let level = START_LEVEL;
  let levels: (number | null)[] = [];
  for (const [index, day] of days.entries()) {
    levels = [];
    const end = lastRead(day.bpm);
    const rest = day.restingHr ?? days.findLast((other) => other.restingHr !== null)?.restingHr;
    if (end < 0 || !rest || rest >= maxHr) {
      level = START_LEVEL;
      continue;
    }
    for (let slot = 0; slot < day.bpm.length; slot += 1) {
      const bpm = day.bpm[slot]!;
      const share = bpm > 0 ? Math.max(0, (bpm - rest) / (maxHr - rest)) : UNREAD_SHARE;
      const nextBedtime = index + 1 < days.length ? days[index + 1]!.bedtimeMin : nightAfter;
      const asleep = isAsleep(slot * SLOT_MINUTES, share, day, nextBedtime);
      const change = hourlyChange(share, asleep);
      level = Math.min(CEILING, Math.max(FLOOR, level + (change * SLOT_MINUTES) / 60));
      levels.push(slot <= end ? Math.round(level) : null);
    }
    // What the watch measured is a better place to start the next day from.
    level = day.battery[lastRead(day.battery)] ?? level;
  }
  return levels;
}
