/** The day's measures of the body over a month, against where the athlete's own days fall (ADR-256). Pure. */
import { median, shiftTrainingDayId } from '@sharpit/app/lib/journal/journal-habit-analysis';
import {
  SLEEP_READING_DAYS,
  SLEEP_TREND_DAYS,
  usualRange,
} from '@sharpit/app/lib/sleep/sleep-reading';

export type DayMeasureKey = 'hrv' | 'restingHr' | 'sleep' | 'stress' | 'steps';

export type DayMeasure = {
  key: DayMeasureKey;
  /** One value a day, oldest first, ending on the day read. */
  values: (number | null)[];
  /** Where eight days in ten fall, and the day in the middle; null under two weeks of them. */
  usual: { low: number; high: number; middle: number } | null;
};

export type DayMeasureRow = {
  hrv: number | null;
  restingHr: number | null;
  sleepMinutes: number | null;
  stress: number | null;
  totalSteps: number | null;
};

const MEASURES: ReadonlyArray<{
  key: DayMeasureKey;
  read: (row: DayMeasureRow) => number | null;
  /** The night is over in the morning; what the day adds up is not comparable before its end. */
  isDayLong: boolean;
}> = [
  { key: 'hrv', read: (row) => row.hrv, isDayLong: false },
  { key: 'restingHr', read: (row) => row.restingHr, isDayLong: false },
  { key: 'sleep', read: (row) => row.sleepMinutes, isDayLong: false },
  { key: 'stress', read: (row) => row.stress, isDayLong: true },
  { key: 'steps', read: (row) => row.totalSteps, isDayLong: true },
];

/** `isOver`: false for the day still running, whose steps and stress are left out of what is usual. */
export function dayMeasures(
  dayId: string,
  rows: ReadonlyMap<string, DayMeasureRow>,
  isOver = true,
): DayMeasure[] {
  const days = Array.from({ length: SLEEP_READING_DAYS }, (_, index) =>
    shiftTrainingDayId(dayId, index + 1 - SLEEP_READING_DAYS)!,
  );
  return MEASURES.flatMap(({ key, read, isDayLong }) => {
    const values = days.map((day) => {
      const row = rows.get(day);
      return row ? read(row) : null;
    });
    if (values.every((value) => value === null)) {
      return [];
    }
    const compared = isDayLong && !isOver ? values.slice(0, -1) : values;
    const range = usualRange(compared);
    const known = compared.filter((value) => value !== null);
    return [
      {
        key,
        values: values.slice(-SLEEP_TREND_DAYS),
        usual: range && { ...range, middle: Math.round(median(known)) },
      },
    ];
  });
}
