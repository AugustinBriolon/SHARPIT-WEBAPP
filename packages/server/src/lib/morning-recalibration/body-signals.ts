import type { BodySignal, SignalDay } from '@sharpit/app/lib/decision-memory/types';
import { isSet } from '@sharpit/shared/value';

/**
 * What the body says this morning, each figure against the athlete's own range (ADR-200). It is
 * both the condition for raising a session and the proof shown with any change.
 *
 * HRV follows the rule of the trials: the mean of the last seven nights against the four weeks
 * before, ± half a standard deviation (Nuuttila 2022, Vesterinen 2016). Outside that range, in
 * either direction, is not a day to add work.
 */

export type Night = {
  /** `yyyy-MM-dd`. */
  day: string;
  hrv: number | null;
  restingHr: number | null;
  sleepMinutes: number | null;
};

export type BodySignalsInput = {
  today: string;
  nights: readonly Night[];
  /** `FatigueState.fatigueLevel`. */
  fatigueLevel: string | null;
  /** Days on which hard work was done, this week; today left out. */
  hardDays: readonly string[];
};

const RECENT_NIGHTS = 7;
const BASELINE_NIGHTS = 28;
/** Four weeks behind a figure: enough to see a drift, few enough to read on a phone. */
const NIGHTS_SHOWN = 28;
const MIN_RECENT = 4;
const MIN_BASELINE = 14;
export const SHORT_NIGHT_MIN = 6 * 60;
/** Hours between two hard days, and hard days a week holds before another is added. */
export const MIN_DAYS_SINCE_HARD = 2;
export const MAX_HARD_DAYS = 1;

const DAY_MS = 86_400_000;
const dayIndex = (day: string): number => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);

type Spread = { mean: number; sd: number; count: number };

function spreadOf(values: readonly number[]): Spread | null {
  if (values.length === 0) {
    return null;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, values.length - 1);
  return { mean, sd: Math.sqrt(variance), count: values.length };
}

const positive = (value: number | null): value is number => isSet(value) && value > 0;

type Window = {
  recent: Night[];
  baseline: Night[];
  tonight: Night | null;
  /** The seven nights ending `age` days ago. */
  weekEnding: (age: number) => Night[];
  /** The nights drawn with a signal, oldest first. */
  shown: Night[];
};

function windowsOf(input: BodySignalsInput): Window {
  const today = dayIndex(input.today);
  const aged = input.nights
    .map((night) => ({ night, age: today - dayIndex(night.day) }))
    .sort((a, b) => b.age - a.age);
  const between = (from: number, to: number) =>
    aged.filter(({ age }) => age >= from && age < to).map(({ night }) => night);
  return {
    recent: between(0, RECENT_NIGHTS),
    baseline: between(RECENT_NIGHTS, RECENT_NIGHTS + BASELINE_NIGHTS),
    tonight: between(0, 1)[0] ?? null,
    weekEnding: (age) => between(age, age + RECENT_NIGHTS),
    shown: between(0, NIGHTS_SHOWN),
  };
}

const measures = (
  nights: readonly Night[],
  read: (night: Night) => number | null,
): { days: SignalDay[] } => ({
  days: nights.flatMap((night) => {
    const value = read(night);
    return positive(value) ? [{ day: night.day, value: Math.round(value) }] : [];
  }),
});

const logHrv = (nights: readonly Night[]): number[] =>
  nights
    .map((night) => night.hrv)
    .filter(positive)
    .map(Math.log);

/** The seven-night mean as it stood each morning: the figure the range is for, not the nights. */
function hrvTrendDays(today: string, weekEnding: Window['weekEnding']): SignalDay[] {
  return Array.from({ length: NIGHTS_SHOWN }, (_, n) => NIGHTS_SHOWN - 1 - n).flatMap((age) => {
    const week = spreadOf(logHrv(weekEnding(age)));
    const day = new Date((dayIndex(today) - age) * DAY_MS).toISOString().slice(0, 10);
    return week && week.count >= MIN_RECENT
      ? [{ day, value: Math.round(Math.exp(week.mean)) }]
      : [];
  });
}

function hrvSignals(today: string, window: Window): BodySignal[] {
  const { recent, baseline, tonight, weekEnding, shown } = window;
  const base = spreadOf(logHrv(baseline));
  if (!base || base.count < MIN_BASELINE) {
    return [];
  }
  const ms = (log: number) => Math.round(Math.exp(log));
  const signals: BodySignal[] = [];
  const trend = spreadOf(logHrv(recent));
  if (trend && trend.count >= MIN_RECENT) {
    const gap = trend.mean - base.mean;
    signals.push({
      key: 'HRV_TREND',
      label: 'VFC sur 7 jours',
      value: `${ms(trend.mean)} ms`,
      reference: `${ms(base.mean - 0.5 * base.sd)} à ${ms(base.mean + 0.5 * base.sd)} ms`,
      status: Math.abs(gap) <= 0.5 * base.sd ? 'GOOD' : gap < 0 ? 'LOW' : 'HIGH',
      days: hrvTrendDays(today, weekEnding),
      low: ms(base.mean - 0.5 * base.sd),
      high: ms(base.mean + 0.5 * base.sd),
    });
  }
  if (positive(tonight?.hrv ?? null)) {
    const log = Math.log(tonight!.hrv!);
    signals.push({
      key: 'HRV_NIGHT',
      label: 'VFC cette nuit',
      value: `${Math.round(tonight!.hrv!)} ms`,
      reference: `${ms(base.mean - base.sd)} ms au moins`,
      status: log < base.mean - base.sd ? 'LOW' : 'GOOD',
      ...measures(shown, (night) => night.hrv),
      low: ms(base.mean - base.sd),
    });
  }
  return signals;
}

function restingHrSignal({ baseline, tonight, shown }: Window): BodySignal[] {
  const base = spreadOf(baseline.map((night) => night.restingHr).filter(positive));
  const value = tonight?.restingHr ?? null;
  if (!base || base.count < MIN_BASELINE || !positive(value)) {
    return [];
  }
  const ceiling = Math.round(base.mean + base.sd);
  return [
    {
      key: 'RESTING_HR',
      label: 'FC au repos',
      value: `${Math.round(value)} bpm`,
      reference: `${ceiling} bpm au plus`,
      status: value > ceiling ? 'HIGH' : 'GOOD',
      ...measures(shown, (night) => night.restingHr),
      high: ceiling,
    },
  ];
}

const clock = (minutes: number): string =>
  `${Math.floor(minutes / 60)} h ${`${Math.round(minutes % 60)}`.padStart(2, '0')}`;

function sleepSignal({ tonight, shown }: Window): BodySignal[] {
  const minutes = tonight?.sleepMinutes ?? null;
  return positive(minutes)
    ? [
        {
          key: 'SLEEP',
          label: 'Sommeil',
          value: clock(minutes),
          reference: '6 h au moins',
          status: minutes < SHORT_NIGHT_MIN ? 'LOW' : 'GOOD',
          ...measures(shown, (night) => night.sleepMinutes),
          low: SHORT_NIGHT_MIN,
        },
      ]
    : [];
}

const FATIGUE_WORDS: Record<string, { value: string; high: boolean }> = {
  FRESH: { value: 'Très basse', high: false },
  FUNCTIONAL_LOW: { value: 'Basse', high: false },
  FUNCTIONAL_HIGH: { value: 'Élevée', high: true },
  ACCUMULATED: { value: 'Accumulée', high: true },
  NON_FUNCTIONAL_RISK: { value: 'Très élevée', high: true },
  OVERREACHING_RISK: { value: 'Très élevée', high: true },
};

function fatigueSignal(level: string | null): BodySignal[] {
  const words = level ? FATIGUE_WORDS[level] : undefined;
  return words
    ? [
        {
          key: 'FATIGUE',
          label: 'Fatigue d’entraînement',
          value: words.value,
          reference: 'Basse au plus',
          status: words.high ? 'HIGH' : 'GOOD',
        },
      ]
    : [];
}

function hardWorkSignal(input: BodySignalsInput): BodySignal {
  const today = dayIndex(input.today);
  const ages = [...new Set(input.hardDays)]
    .map((day) => today - dayIndex(day))
    .filter((age) => age > 0 && age < RECENT_NIGHTS);
  const since = ages.length > 0 ? Math.min(...ages) : null;
  const isTooMuch = ages.length > MAX_HARD_DAYS || (since ?? RECENT_NIGHTS) < MIN_DAYS_SINCE_HARD;
  return {
    key: 'HARD_WORK',
    label: 'Séances dures, 7 jours',
    value: since === null ? 'Aucune' : `${ages.length}, il y a ${since} j`,
    reference: '1 au plus, il y a 2 j',
    status: isTooMuch ? 'HIGH' : 'GOOD',
    days: Array.from({ length: RECENT_NIGHTS }, (_, n) => RECENT_NIGHTS - 1 - n).map((age) => ({
      day: new Date((today - age) * DAY_MS).toISOString().slice(0, 10),
      value: ages.includes(age) ? 1 : 0,
    })),
  };
}

/** The morning's signals, in the order they are read. A figure without a range is left out. */
export function readBodySignals(input: BodySignalsInput): BodySignal[] {
  const windows = windowsOf(input);
  return [
    ...hrvSignals(input.today, windows),
    ...restingHrSignal(windows),
    ...sleepSignal(windows),
    ...fatigueSignal(input.fatigueLevel),
    hardWorkSignal(input),
  ];
}

/**
 * Adding work takes proof, not the absence of a problem: the HRV of the week and of last night must
 * be known, and every signal read must be in its range.
 */
export function supportsMoreWork(signals: readonly BodySignal[]): boolean {
  return (
    (['HRV_TREND', 'HRV_NIGHT'] as const).every((key) =>
      signals.some((signal) => signal.key === key),
    ) && signals.every((signal) => signal.status === 'GOOD')
  );
}
