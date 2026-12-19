import { isSet } from '@sharpit/shared/value';

export type TravelDateRange = {
  startDate: Date | string;
  endDate: Date | string;
};

const DAY_MS = 86_400_000;
const parsedTimes = new Map<string, number>();

/**
 * The UTC calendar day of a value, as a day number: what `toUtcDateOnly` floors to, without
 * building a Date. A string is parsed once (ADR-203: the plan Gate reads the same trip dates for
 * every day of every pass).
 */
function utcDayNumber(value: Date | string): number {
  if (typeof value !== 'string') {
    return Math.floor(value.getTime() / DAY_MS);
  }
  let time = parsedTimes.get(value);
  if (time === undefined) {
    time = new Date(value).getTime();
    if (parsedTimes.size >= 10_000) {
      parsedTimes.clear();
    }
    parsedTimes.set(value, time);
  }
  return Math.floor(time / DAY_MS);
}

/** Inclusive calendar-day overlap on UTC date-only bounds. */
export function travelRangesOverlap(a: TravelDateRange, b: TravelDateRange): boolean {
  return (
    utcDayNumber(a.startDate) <= utcDayNumber(b.endDate) &&
    utcDayNumber(a.endDate) >= utcDayNumber(b.startDate)
  );
}

export function filterTravelsOverlappingRange<T extends TravelDateRange & { type?: string }>(
  contexts: readonly T[],
  rangeStart: Date,
  rangeEnd: Date,
): T[] {
  const range = { startDate: rangeStart, endDate: rangeEnd };
  return contexts.filter((context) => {
    if (isSet(context.type) && context.type !== 'TRAVEL') {
      return false;
    }
    return travelRangesOverlap(context, range);
  });
}
