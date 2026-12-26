import { frenchPublicHolidays } from '@sharpit/app/lib/date/french-public-holidays';
import {
  clockMinutes,
  type TrainingAvailability,
  type Weekday,
} from '@sharpit/app/lib/training-availability/types';

/** Minutes past midnight, `[start, end]`. */
export type DayWindow = readonly [number, number];

const WHOLE_DAY: DayWindow = [6 * 60, 21 * 60];

/**
 * Where a session may start on a day, the athlete's own words first: the slots of that weekday, then
 * the hours they train in on any day. The widest window only serves an athlete who declared none.
 * A public holiday is not the working day the slots describe (ADR-208).
 */
export function dayWindows(week: TrainingAvailability, dayKey: string): DayWindow[][] {
  const hours: DayWindow = [
    clockMinutes(week.earliestStart) ?? WHOLE_DAY[0],
    clockMinutes(week.latestEnd) ?? WHOLE_DAY[1],
  ];
  const weekday = new Date(`${dayKey}T12:00:00Z`).getUTCDay() as Weekday;
  const holiday = frenchPublicHolidays(Number(dayKey.slice(0, 4))).includes(dayKey);
  const slots = (holiday ? [] : (week.days?.[`${weekday}`]?.slots ?? []))
    .map((slot): DayWindow => [clockMinutes(slot.start) ?? 0, clockMinutes(slot.end) ?? 0])
    .sort((a, b) => a[0] - b[0]);
  return slots.length > 0 ? [slots, [hours]] : [[hours]];
}
