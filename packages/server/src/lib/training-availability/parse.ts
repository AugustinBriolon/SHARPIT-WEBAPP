import {
  AVAILABILITY_SPORTS,
  clockMinutes,
  DAY_LENGTHS,
  EMPTY_TRAINING_AVAILABILITY,
  isTrainingIntensity,
  isWeekday,
  MAX_SESSIONS_PER_WEEK,
  MIN_SESSIONS_PER_WEEK,
  orderWeekdays,
  type AvailabilitySport,
  type DayPlan,
  type TimeWindow,
  type TrainingAvailability,
  type Weekday,
} from '@sharpit/app/lib/training-availability/types';

/** Out-of-range or non-integer counts read as "not declared", never as a clamp. */
function parseSessionsPerWeek(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    return null;
  }
  if (raw < MIN_SESSIONS_PER_WEEK || raw > MAX_SESSIONS_PER_WEEK) {
    return null;
  }
  return raw;
}

function parseWeekdays(raw: unknown): Weekday[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return orderWeekdays(raw.filter(isWeekday));
}

function parseClock(raw: unknown): string | undefined {
  return typeof raw === 'string' && clockMinutes(raw) !== null ? raw : undefined;
}

function parseSlots(raw: unknown): TimeWindow[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .map((slot) => ({ start: parseClock(slot?.start), end: parseClock(slot?.end) }))
    .filter(
      (slot): slot is TimeWindow =>
        !!slot.start && !!slot.end && clockMinutes(slot.start)! < clockMinutes(slot.end)!,
    )
    .slice(0, 4);
}

function parseDayPlan(raw: unknown): DayPlan | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as { slots?: unknown; length?: unknown; sports?: unknown };
  const plan: DayPlan = {};
  const slots = parseSlots(record.slots);
  if (slots.length > 0) {
    plan.slots = slots;
  }
  if ((DAY_LENGTHS as readonly unknown[]).includes(record.length)) {
    plan.length = record.length as DayPlan['length'];
  }
  if (Array.isArray(record.sports)) {
    const sports = AVAILABILITY_SPORTS.filter((sport) =>
      (record.sports as unknown[]).includes(sport),
    );
    if (sports.length > 0) {
      plan.sports = sports as AvailabilitySport[];
    }
  }
  return Object.keys(plan).length > 0 ? plan : null;
}

function parseDays(raw: unknown): TrainingAvailability['days'] {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const days: NonNullable<TrainingAvailability['days']> = {};
  for (const [key, value] of Object.entries(raw)) {
    const day = Number(key);
    const plan = isWeekday(day) ? parseDayPlan(value) : null;
    if (plan) {
      days[`${day as Weekday}`] = plan;
    }
  }
  return Object.keys(days).length > 0 ? days : undefined;
}

function parseIntIn(raw: unknown, min: number, max: number): number | undefined {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= min && raw <= max
    ? raw
    : undefined;
}

/** The structured week's fields, each kept only when readable (ADR-152). */
function parseStructuredWeek(record: Record<string, unknown>): Partial<TrainingAvailability> {
  const week: Partial<TrainingAvailability> = {};
  const earliest = parseClock(record.earliestStart);
  const latest = parseClock(record.latestEnd);
  // A window that closes before it opens says nothing usable: both are dropped.
  const closesBeforeOpening =
    !!earliest && !!latest && clockMinutes(earliest)! >= clockMinutes(latest)!;
  if (earliest && !closesBeforeOpening) {
    week.earliestStart = earliest;
  }
  if (latest && !closesBeforeOpening) {
    week.latestEnd = latest;
  }
  const days = parseDays(record.days);
  if (days) {
    week.days = days;
  }
  const gap = parseIntIn(record.minHoursBetweenSessions, 1, 12);
  if (gap !== undefined) {
    week.minHoursBetweenSessions = gap;
  }
  if (typeof record.gymAccess === 'boolean') {
    week.gymAccess = record.gymAccess;
  }
  const strength = parseIntIn(record.minGymStrengthPerWeek, 1, 7);
  if (strength !== undefined) {
    week.minGymStrengthPerWeek = strength;
  }
  return week;
}

/**
 * Read a stored blob into a usable shape. Anything unreadable degrades to
 * "nothing declared" rather than throwing — an athlete who predates the field
 * must still get a coach prompt.
 */
export function normalizeTrainingAvailability(raw: unknown): TrainingAvailability {
  if (!raw || typeof raw !== 'object') {
    return EMPTY_TRAINING_AVAILABILITY;
  }
  const record = raw as {
    targetSessionsPerWeek?: unknown;
    availableWeekdays?: unknown;
    intensity?: unknown;
  };
  const availability: TrainingAvailability = {
    version: 1,
    targetSessionsPerWeek: parseSessionsPerWeek(record.targetSessionsPerWeek),
    availableWeekdays: parseWeekdays(record.availableWeekdays),
  };
  // An unknown word reads as undeclared, like an out-of-range count.
  if (isTrainingIntensity(record.intensity)) {
    availability.intensity = record.intensity;
  }
  return { ...availability, ...parseStructuredWeek(raw as Record<string, unknown>) };
}

/** Explicit null clears the column; anything else is normalised before it is written. */
export function sanitizeTrainingAvailabilityForPersist(raw: unknown): TrainingAvailability | null {
  if (raw === null) {
    return null;
  }
  return normalizeTrainingAvailability(raw);
}

/** True when the athlete declared at least one of the two answers. */
export function hasDeclaredAvailability(availability: TrainingAvailability): boolean {
  return availability.targetSessionsPerWeek !== null || availability.availableWeekdays.length > 0;
}
