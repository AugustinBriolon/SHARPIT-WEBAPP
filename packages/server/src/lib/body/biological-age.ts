/**
 * Biological age (ADR-045, v2 ADR-166): a training estimate, never a diagnosis. The base is the
 * VO₂max fitness age — the age at which the healthy-population mean VO₂max equals the athlete's —
 * blended with Levine's PhenoAge when a recent blood test has its nine markers, then nudged by a
 * capped resting HR adjustment. Pure — no clock, no database.
 */

import { PHENOAGE_MARKERS, phenoAge, phenoAgeBiomarkers } from '@sharpit/server/lib/body/phenoage';

export const BIOLOGICAL_AGE_METHOD = 'fitness+phenoage-v2';

export type ReferenceSex = 'female' | 'male';

/**
 * Mean VO₂max (mL·kg⁻¹·min⁻¹) by decade, placed at the decade midpoint — HUNT3 Fitness Study,
 * Loe et al., PLoS ONE 2013;8(5):e64319. The 70+ group is placed at 75.
 */
type ReferencePoint = readonly [age: number, vo2: number];

const HUNT3_MEAN_VO2MAX: Record<ReferenceSex, readonly ReferencePoint[]> = {
  female: [
    [25, 43],
    [35, 40],
    [45, 38],
    [55, 34],
    [65, 31],
    [75, 27],
  ],
  male: [
    [25, 54],
    [35, 49],
    [45, 47],
    [55, 42],
    [65, 39],
    [75, 34],
  ],
};

const MIN_AGE = 20;
const MAX_AGE = 80;
const DAY_MS = 24 * 60 * 60 * 1000;

/** How much a VO₂max reading is trusted by its age in days; too old gives no estimate. */
const CONFIDENCE_BY_READING_AGE = [
  { maxDays: 30, confidence: 0.9 },
  { maxDays: 90, confidence: 0.6 },
] as const;

const READING_MAX_DAYS = Math.max(...CONFIDENCE_BY_READING_AGE.map((band) => band.maxDays));

function interpolateAge(vo2max: number, a: ReferencePoint, b: ReferencePoint): number {
  const [ageA, vo2A] = a;
  const [ageB, vo2B] = b;
  return ageA + ((vo2max - vo2A) * (ageB - ageA)) / (vo2B - vo2A);
}

/**
 * Age whose reference mean equals `vo2max`: linear between midpoints, extended along the end
 * segments, clamped to 20–80. Rounded to whole years — the method cannot say more.
 */
export function fitnessAge(vo2max: number, sex: ReferenceSex): number {
  const table = HUNT3_MEAN_VO2MAX[sex];
  // Means fall with age: the segment ends at the first midpoint at or below the reading.
  const firstAtOrBelow = table.findIndex(([, vo2]) => vo2 <= vo2max);
  const end =
    firstAtOrBelow === -1
      ? table.length - 1
      : Math.min(Math.max(firstAtOrBelow, 1), table.length - 1);
  const age = interpolateAge(vo2max, table[end - 1], table[end]);
  return Math.round(Math.min(MAX_AGE, Math.max(MIN_AGE, age)));
}

/** The HUNT3 mean VO₂max at `age` for `sex`: linear between decade midpoints, flat beyond. */
export function referenceVo2max(age: number, sex: ReferenceSex): number {
  const table = HUNT3_MEAN_VO2MAX[sex];
  const [[firstAge, firstVo2]] = table;
  const [lastAge, lastVo2] = table[table.length - 1];
  if (age <= firstAge) {
    return firstVo2;
  }
  if (age >= lastAge) {
    return lastVo2;
  }
  const end = table.findIndex(([midpoint]) => midpoint >= age);
  const [ageA, vo2A] = table[end - 1];
  const [ageB, vo2B] = table[end];
  return vo2A + ((age - ageA) * (vo2B - vo2A)) / (ageB - ageA);
}

export function ageInYears(birthDate: Date, now: Date): number {
  let years = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < birthDate.getUTCMonth() ||
    (now.getUTCMonth() === birthDate.getUTCMonth() && now.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) {
    years -= 1;
  }
  return years;
}

export type BiologicalAgeInputs = {
  birthDate: Date | null;
  sex: string | null;
  vo2maxRunning: number | null;
  vo2maxCycling: number | null;
  /** When the VO₂max values were last read (Garmin import, else profile edit). */
  vo2maxMeasuredAt: Date | null;
  /** The latest blood test of the last 365 days, its results already opened. */
  bloodTest?: {
    sampledAt: Date;
    results: ReadonlyArray<{ markerKey: string; value: number; unit: string }>;
  } | null;
  /** Resting HR readings (DailyHealth), any order and window: the last 14 days are read. */
  restingHr?: ReadonlyArray<{ date: Date; restingHr: number | null }>;
};

export type BiologicalAgeContribution = {
  key: 'vo2max' | 'phenoAge' | 'restingHr';
  /** Signed years this input puts the estimate away from the chronological age, before weighting. */
  years: number;
  /** Its share of the estimate; an adjustment is added whole (1). */
  weight: number;
  /** ISO date of the reading it rests on. */
  asOf: string;
  /** What was read, and the mean at that age and sex it is held against (ADR-261). */
  value?: number;
  reference?: number;
  /** ISO date past which the reading is too old to estimate anything. */
  usableUntil?: string;
};

export type BiologicalAge = {
  years: number;
  chronologicalYears: number;
  method: typeof BIOLOGICAL_AGE_METHOD;
  confidence: number;
  confidenceBand: 'low' | 'medium' | 'high';
  /** Kept to the v1 values so older apps still decode it; `contributions` says the rest. */
  inputs: Array<'vo2maxRun' | 'vo2maxBike' | 'sex' | 'birthDate'>;
  contributions: BiologicalAgeContribution[];
  /** PhenoAge markers the latest blood test lacks (catalog keys): what to ask the lab for. */
  missingBloodMarkers: string[];
  computedAt: string;
};

export function isReferenceSex(sex: string | null): sex is ReferenceSex {
  return sex === 'female' || sex === 'male';
}

function readingConfidence(measuredAt: Date, now: Date): number | null {
  const days = (now.getTime() - measuredAt.getTime()) / DAY_MS;
  return CONFIDENCE_BY_READING_AGE.find((band) => days <= band.maxDays)?.confidence ?? null;
}

const YEAR_DAYS = 365.25;

/** Blood weight in the blend by test age (ADR-166): 0.5 up to 90 days, then linear to 0 at 365. */
export function bloodTestWeight(sampledAt: Date, now: Date): number {
  const days = (now.getTime() - sampledAt.getTime()) / DAY_MS;
  if (days <= 90) {
    return 0.5;
  }
  return days >= 365 ? 0 : (0.5 * (365 - days)) / (365 - 90);
}

/**
 * Mean resting pulse of healthy adults, NHANES 1999–2008 — Ostchega Y et al., National Health
 * Statistics Reports no. 41, 2011, Tables 2–3. Men are flat (71; 70 at 60–79), women 76 then 73.
 */
export function restingHrNorm(age: number, sex: ReferenceSex): number {
  if (sex === 'female') {
    return age < 40 ? 76 : 73;
  }
  return age >= 60 && age < 80 ? 70 : 71;
}

/**
 * Years per beat/min above the norm: all-cause mortality RR 1.09 per 10 bpm (Zhang D et al.,
 * CMAJ 2016;188(3):E53) turned into years with PhenoAge's Gompertz rate 0.090165 per year.
 */
const RESTING_HR_YEARS_PER_BPM = Math.log(1.09) / 0.090165 / 10;
const ADJUSTMENT_CAP_YEARS = 2;
const TOTAL_ADJUSTMENT_CAP_YEARS = 5;
const RESTING_HR_WINDOW_DAYS = 14;
const RESTING_HR_MIN_READINGS = 7;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The 14-day median resting HR and its latest day, null under 7 readings. */
export function restingHrMedian(
  rows: ReadonlyArray<{ date: Date; restingHr: number | null }>,
  now: Date,
): { bpm: number; asOf: Date } | null {
  const since = now.getTime() - RESTING_HR_WINDOW_DAYS * DAY_MS;
  const recent = rows.filter(
    (row): row is { date: Date; restingHr: number } =>
      row.restingHr !== null && row.date.getTime() >= since && row.date <= now,
  );
  if (recent.length < RESTING_HR_MIN_READINGS) {
    return null;
  }
  const asOf = new Date(Math.max(...recent.map((row) => row.date.getTime())));
  return { bpm: median(recent.map((row) => row.restingHr)), asOf };
}

type Source = BiologicalAgeContribution & { confidence: number };

function vo2maxSource(inputs: BiologicalAgeInputs, exactAge: number, now: Date): Source | null {
  const vo2max = inputs.vo2maxRunning ?? inputs.vo2maxCycling;
  if (!isReferenceSex(inputs.sex) || !vo2max || !inputs.vo2maxMeasuredAt) {
    return null;
  }
  const confidence = readingConfidence(inputs.vo2maxMeasuredAt, now);
  if (confidence === null) {
    return null;
  }
  return {
    key: 'vo2max',
    years: fitnessAge(vo2max, inputs.sex) - exactAge,
    weight: 1,
    asOf: inputs.vo2maxMeasuredAt.toISOString(),
    value: vo2max,
    reference: referenceVo2max(exactAge, inputs.sex),
    usableUntil: new Date(
      inputs.vo2maxMeasuredAt.getTime() + READING_MAX_DAYS * DAY_MS,
    ).toISOString(),
    confidence,
  };
}

function phenoAgeSource(
  inputs: BiologicalAgeInputs,
  exactAge: number,
  now: Date,
): { source: Source | null; missing: string[] } {
  if (!inputs.bloodTest) {
    return { source: null, missing: [...PHENOAGE_MARKERS] };
  }
  const { markers, missing } = phenoAgeBiomarkers(inputs.bloodTest.results);
  const weight = bloodTestWeight(inputs.bloodTest.sampledAt, now);
  if (!markers || weight === 0) {
    return { source: null, missing };
  }
  return {
    source: {
      key: 'phenoAge',
      years: phenoAge(markers, exactAge) - exactAge,
      weight,
      asOf: inputs.bloodTest.sampledAt.toISOString(),
      // Freshness on 0–1 (the weight over its 0.5 ceiling), PhenoAge alone tops at 0.6.
      confidence: 0.6 * (weight / 0.5),
    },
    missing: [],
  };
}

function restingHrSource(inputs: BiologicalAgeInputs, exactAge: number, now: Date): Source | null {
  const reading = inputs.restingHr && restingHrMedian(inputs.restingHr, now);
  if (!reading || !isReferenceSex(inputs.sex)) {
    return null;
  }
  const delta = reading.bpm - restingHrNorm(exactAge, inputs.sex);
  return {
    key: 'restingHr',
    years: clamp(delta * RESTING_HR_YEARS_PER_BPM, ADJUSTMENT_CAP_YEARS),
    weight: 1,
    asOf: reading.asOf.toISOString(),
    value: reading.bpm,
    reference: restingHrNorm(exactAge, inputs.sex),
    confidence: 0,
  };
}

/** Best source's confidence, +0.05 per further input, at most 0.95 (ADR-166). */
function combinedConfidence(sources: Source[]): number {
  const best = Math.max(...sources.map((source) => source.confidence));
  return Math.round(Math.min(0.95, best + 0.05 * (sources.length - 1)) * 100) / 100;
}

export function confidenceBand(confidence: number): BiologicalAge['confidenceBand'] {
  if (confidence >= 0.8) {
    return 'high';
  }
  return confidence >= 0.5 ? 'medium' : 'low';
}

/**
 * VO₂max fitness age blended with PhenoAge by blood test age, plus the capped resting HR
 * adjustment (ADR-166). Null without a birth date or without either base input.
 */
export function estimateBiologicalAge(
  inputs: BiologicalAgeInputs,
  now: Date,
): BiologicalAge | null {
  if (!inputs.birthDate) {
    return null;
  }
  const exactAge = (now.getTime() - inputs.birthDate.getTime()) / DAY_MS / YEAR_DAYS;
  const vo2max = vo2maxSource(inputs, exactAge, now);
  const { source: pheno, missing } = phenoAgeSource(inputs, exactAge, now);
  if (!vo2max && !pheno) {
    return null;
  }
  // Blood takes its weight from the fitness age; alone it carries the whole estimate.
  if (vo2max && pheno) {
    vo2max.weight = 1 - pheno.weight;
  } else if (pheno) {
    pheno.weight = 1;
  }
  const bases = [vo2max, pheno].filter((source): source is Source => source !== null);
  const restingHr = restingHrSource(inputs, exactAge, now);
  const adjustments = restingHr ? [restingHr] : [];
  const base = bases.reduce((sum, source) => sum + source.weight * source.years, 0);
  const adjustment = clamp(
    adjustments.reduce((sum, source) => sum + source.years, 0),
    TOTAL_ADJUSTMENT_CAP_YEARS,
  );
  const confidence = combinedConfidence([...bases, ...adjustments]);
  return {
    years: Math.round(exactAge + base + adjustment),
    chronologicalYears: ageInYears(inputs.birthDate, now),
    method: BIOLOGICAL_AGE_METHOD,
    confidence,
    confidenceBand: confidenceBand(confidence),
    inputs: [
      ...(vo2max ? [inputs.vo2maxRunning ? ('vo2maxRun' as const) : ('vo2maxBike' as const)] : []),
      ...(isReferenceSex(inputs.sex) && (vo2max || restingHr) ? (['sex'] as const) : []),
      'birthDate',
    ],
    contributions: [...bases, ...adjustments].map((source) => ({
      key: source.key,
      years: round1(source.years),
      weight: Math.round(source.weight * 100) / 100,
      asOf: source.asOf,
      ...(source.value !== undefined && { value: round1(source.value) }),
      ...(source.reference !== undefined && { reference: round1(source.reference) }),
      ...(source.usableUntil && { usableUntil: source.usableUntil }),
    })),
    missingBloodMarkers: missing,
    computedAt: now.toISOString(),
  };
}
