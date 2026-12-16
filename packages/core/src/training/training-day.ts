/**
 * Athlete calendar day starts at local midnight by default.
 * Pre-dawn cutoff (e.g. 4) remains available via `trainingDayStartHour` when configured.
 */
export const DEFAULT_TRAINING_DAY_START_HOUR = 0;
export const DEFAULT_TRAINING_DAY_TIMEZONE = 'Europe/Paris';

export type TrainingDayOptions = {
  timezone?: string;
  trainingDayStartHour?: number;
};

/** One per time zone: building a formatter costs ten times what formatting with it does. */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    });
    formatters.set(timezone, formatter);
  }
  return formatter;
}

function formatPartsInTimezone(date: Date, timezone: string) {
  return Object.fromEntries(
    formatterFor(timezone)
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  ) as Record<string, string>;
}

export function computeTrainingDayId(timestamp: Date, options: TrainingDayOptions = {}): string {
  const timezone = options.timezone ?? DEFAULT_TRAINING_DAY_TIMEZONE;
  const trainingDayStartHour = options.trainingDayStartHour ?? DEFAULT_TRAINING_DAY_START_HOUR;
  const parts = formatPartsInTimezone(timestamp, timezone);
  // Some engines report midnight as "24" with hour12:false — normalize to 0–23.
  const localHour = Number.parseInt(parts.hour, 10) % 24;

  if (localHour < trainingDayStartHour) {
    const previousDay = new Date(timestamp.getTime() - 24 * 60 * 60_000);
    const previousParts = formatPartsInTimezone(previousDay, timezone);
    return `${previousParts.year}-${previousParts.month}-${previousParts.day}`;
  }

  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function trainingDayIdForNow(
  options: TrainingDayOptions = {},
  now: Date = new Date(),
): string {
  return computeTrainingDayId(now, options);
}

export function addTrainingDays(trainingDayId: string, days: number): string {
  const [year, month, day] = trainingDayId.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

export function activityMatchesTrainingDay(
  activityDate: Date | string,
  trainingDayId: string,
  options: TrainingDayOptions = {},
): boolean {
  return computeTrainingDayId(new Date(activityDate), options) === trainingDayId;
}

export function approximateTrainingDayUtcRange(trainingDayId: string): {
  gte: Date;
  lte: Date;
} {
  const previousDay = addTrainingDays(trainingDayId, -1);
  const nextDay = addTrainingDays(trainingDayId, 1);
  return {
    gte: new Date(`${previousDay}T00:00:00.000Z`),
    lte: new Date(`${nextDay}T23:59:59.999Z`),
  };
}

/** Local noon Date for a YYYY-MM-DD training day id (safe for PlannedSession.date). */
export function trainingDayIdToDate(trainingDayId: string): Date {
  const [year, month, day] = trainingDayId.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

export function localDateLabel(trainingDayId: string): string {
  const [year, month, day] = trainingDayId.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}
