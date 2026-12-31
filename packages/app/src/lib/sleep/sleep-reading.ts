/**
 * What the Sommeil page reads around a night (ADR-254): each measure over a month against the
 * range the athlete's own nights fall in, and what goes with a longer or a shorter night. Pure.
 */
import {
  compareFactorOutcome,
  MIN_N_PER_GROUP_MEDIUM,
  NET_FALSE_DISCOVERY_RATE,
  shiftTrainingDayId,
  type JournalAnalysisDay,
  type RecordedFactor,
} from '@sharpit/app/lib/journal/journal-habit-analysis';
import { benjaminiHochberg } from '@sharpit/app/lib/journal/journal-habit-statistics';
import { cumulativeSleepDebt, SLEEP_DEBT_NIGHTS } from '@sharpit/app/lib/sleep/sleep';

/** What is drawn. */
export const SLEEP_TREND_DAYS = 31;
/** What is usual, and what weighs, are read on three months. */
export const SLEEP_READING_DAYS = 91;
/** Under two weeks of nights nothing is called usual. */
const MIN_NIGHTS_FOR_USUAL = 14;
/** Above an hour and a half over two weeks, a debt is worth catching up. */
const DEBT_WORTH_CATCHING_MIN = 90;
const DAY_MIN = 24 * 60;
const HEART_SLOT_MIN = 10;

export type SleepMeasureKey =
  'awake' | 'hrv' | 'restingHr' | 'rem' | 'deep' | 'bedtime' | 'wake' | 'debt';

export type SleepMeasure = {
  key: SleepMeasureKey;
  /** One value a day, oldest first, ending on the day read. A bedtime before midnight is negative. */
  values: (number | null)[];
  usual: { low: number; high: number } | null;
};

export type SleepWeightKey = 'beforeMidnight' | 'mobility' | 'strength' | 'cardio' | 'lateSport';

export type SleepWeight = {
  key: SleepWeightKey;
  /** Sleep gained, or lost under zero, on the nights that had it. */
  minutes: number;
  nights: number;
  /** Holds once every contrast tested is counted; else it may still be chance. */
  isSure: boolean;
};

export type SleepReading = {
  measures: SleepMeasure[];
  weights: SleepWeight[];
  /** The heart from bed to wake, a mean every ten minutes; null where the watch read nothing. */
  heart: (number | null)[] | null;
};

export type SleepReadingNight = {
  sleepMinutes: number | null;
  sleepDeepMin: number | null;
  sleepRemMin: number | null;
  sleepAwakeMin: number | null;
  sleepBedtimeMin: number | null;
  sleepWakeMin: number | null;
  hrv: number | null;
  restingHr: number | null;
};

export type SleepReadingSession = { sport: string; minutes: number; startMinute: number };

export type SleepReadingInput = {
  dayId: string;
  targetMin: number;
  nights: ReadonlyMap<string, SleepReadingNight>;
  sessions: ReadonlyMap<string, readonly SleepReadingSession[]>;
  mobility: ReadonlyMap<string, RecordedFactor>;
  excludedDayIds: ReadonlySet<string>;
  /** Ten-minute slots from midnight, 0 where nothing was read. */
  heart: { evening: readonly number[]; morning: readonly number[] };
};

/** Minutes from midnight, a bedtime of the evening before being negative. */
export function bedtimeFromMidnight(minutes: number): number {
  return minutes >= DAY_MIN / 2 ? minutes - DAY_MIN : minutes;
}

/** The days ending on `dayId`, oldest first. */
function daysUntil(dayId: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => shiftTrainingDayId(dayId, index + 1 - count)!);
}

function quantile(sorted: readonly number[], share: number): number {
  const place = (sorted.length - 1) * share;
  const below = Math.floor(place);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below]! + (sorted[above]! - sorted[below]!) * (place - below);
}

/** Where eight nights in ten fall; null under two weeks of them. */
export function usualRange(values: readonly (number | null)[]): SleepMeasure['usual'] {
  const known = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
  if (known.length < MIN_NIGHTS_FOR_USUAL) {
    return null;
  }
  return { low: Math.round(quantile(known, 0.1)), high: Math.round(quantile(known, 0.9)) };
}

const NIGHT_MEASURES: ReadonlyArray<{
  key: SleepMeasureKey;
  read: (night: SleepReadingNight) => number | null;
}> = [
  { key: 'awake', read: (night) => night.sleepAwakeMin },
  { key: 'hrv', read: (night) => night.hrv },
  { key: 'restingHr', read: (night) => night.restingHr },
  { key: 'rem', read: (night) => night.sleepRemMin },
  { key: 'deep', read: (night) => night.sleepDeepMin },
  {
    key: 'bedtime',
    read: (night) =>
      night.sleepBedtimeMin === null ? null : bedtimeFromMidnight(night.sleepBedtimeMin),
  },
  { key: 'wake', read: (night) => night.sleepWakeMin },
];

function debtMeasure(input: SleepReadingInput): SleepMeasure {
  const days = daysUntil(input.dayId, SLEEP_READING_DAYS);
  const values = days.slice(-SLEEP_TREND_DAYS).map((dayId) => {
    const known = days
      .filter((day) => day <= dayId)
      .map((day) => input.nights.get(day)?.sleepMinutes ?? null)
      .filter((minutes) => minutes !== null)
      .slice(-SLEEP_DEBT_NIGHTS);
    return cumulativeSleepDebt(known, input.targetMin);
  });
  return { key: 'debt', values, usual: { low: 0, high: DEBT_WORTH_CATCHING_MIN } };
}

function sleepMeasures(input: SleepReadingInput): SleepMeasure[] {
  const days = daysUntil(input.dayId, SLEEP_READING_DAYS);
  const measures = NIGHT_MEASURES.map(({ key, read }) => {
    const values = days.map((day) => {
      const night = input.nights.get(day);
      return night ? read(night) : null;
    });
    return { key, values: values.slice(-SLEEP_TREND_DAYS), usual: usualRange(values) };
  });
  return [...measures, debtMeasure(input)].filter(({ values }) =>
    values.some((value) => value !== null),
  );
}

/** Shorter than this, a session is a warm-up or a commute. */
const MIN_SESSION_MIN = 20;
const LATE_FROM_MIN = 18 * 60;
const CARDIO = new Set(['RUN', 'BIKE', 'SWIM', 'TRIATHLON']);
const said = (is: boolean): RecordedFactor => (is ? 'yes' : 'no');

/** What a day held, read against the night that follows it. */
function dayFactors(
  input: SleepReadingInput,
  dayId: string,
): Record<SleepWeightKey, RecordedFactor | null> {
  const sessions = (input.sessions.get(dayId) ?? []).filter(
    ({ minutes }) => minutes >= MIN_SESSION_MIN,
  );
  const bedtime = input.nights.get(shiftTrainingDayId(dayId, 1)!)?.sleepBedtimeMin ?? null;
  return {
    beforeMidnight: bedtime === null ? null : said(bedtimeFromMidnight(bedtime) < 0),
    mobility: input.mobility.get(dayId) ?? null,
    strength: said(sessions.some(({ sport }) => sport === 'STRENGTH')),
    cardio: said(sessions.some(({ sport }) => CARDIO.has(sport))),
    lateSport: said(sessions.some(({ startMinute }) => startMinute >= LATE_FROM_MIN)),
  };
}

const WEIGHT_KEYS: readonly SleepWeightKey[] = [
  'beforeMidnight',
  'mobility',
  'strength',
  'cardio',
  'lateSport',
];

/**
 * The journal's own method (ADR-098, ADR-140): medians, the weekend and the slow trend taken out,
 * spells rather than days, trips and illness left out, and the correction for testing several.
 * The day's load is left in: for a session, it is the effect asked about.
 */
function sleepWeights(input: SleepReadingInput): SleepWeight[] {
  const days: JournalAnalysisDay[] = daysUntil(input.dayId, SLEEP_READING_DAYS + 1).map(
    (dayId) => ({
      trainingDayId: dayId,
      factors: dayFactors(input, dayId),
      sleepMinutes: input.nights.get(dayId)?.sleepMinutes ?? null,
      recoveryScore: null,
      bodyBattery: null,
    }),
  );
  const effects = WEIGHT_KEYS.flatMap((key) => {
    const effect = compareFactorOutcome(days, key, 'sleepMinutes', {
      excludedDayIds: input.excludedDayIds,
    });
    return effect && Math.min(effect.nYes, effect.nNo) >= MIN_N_PER_GROUP_MEDIUM
      ? [{ key, effect }]
      : [];
  });
  const adjusted = benjaminiHochberg(effects.map(({ effect }) => effect.pValue));
  return effects
    .map(({ key, effect }, index) => ({
      key,
      minutes: Math.round(effect.medianYes - effect.medianNo),
      nights: effect.nYes,
      isSure: effect.confidence === 'high' && adjusted[index]! <= NET_FALSE_DISCOVERY_RATE,
    }))
    .sort((a, b) => Number(b.isSure) - Number(a.isSure) || b.minutes - a.minutes);
}

/** The slots between bed and wake, across midnight; null when the watch read less than half of them. */
export function nightHeart(
  heart: SleepReadingInput['heart'],
  bedtimeMin: number | null,
  wakeMin: number | null,
): SleepReading['heart'] {
  if (bedtimeMin === null || wakeMin === null) {
    return null;
  }
  const perDay = DAY_MIN / HEART_SLOT_MIN;
  const bed = Math.floor(bedtimeFromMidnight(bedtimeMin) / HEART_SLOT_MIN);
  const wake = Math.ceil(wakeMin / HEART_SLOT_MIN);
  if (wake <= bed) {
    return null;
  }
  const slots = Array.from({ length: wake - bed }, (_, index) => {
    const slot = bed + index;
    return (slot < 0 ? heart.evening[perDay + slot] : heart.morning[slot]) || null;
  });
  return slots.filter((bpm) => bpm !== null).length * 2 >= slots.length ? slots : null;
}

export function readSleep(input: SleepReadingInput): SleepReading {
  const night = input.nights.get(input.dayId);
  return {
    measures: sleepMeasures(input),
    weights: sleepWeights(input),
    heart: nightHeart(input.heart, night?.sleepBedtimeMin ?? null, night?.sleepWakeMin ?? null),
  };
}
