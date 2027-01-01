import {
  predictRunRaces,
  type PredictionConfidence,
  RIEGEL_EXPONENT,
} from '@sharpit/app/lib/training/periodization/performance-predictor';
import {
  HR_PERCENT_ZONE_BOUNDS,
  HR_ZONE_NAMES,
  LTHR_ZONE_BOUNDS,
} from '@sharpit/app/lib/training/hr-zone-bounds';

/**
 * Training intensities as a share of VMA (maximal aerobic speed), as French coaching uses them,
 * with the track distances a coach would time each one on (a kilometre is the pace itself).
 */
export const VMA_INTENSITIES = [
  { name: 'Endurance fondamentale', from: 0.6, to: 0.7, splits: [] },
  { name: 'Allure marathon', from: 0.75, to: 0.8, splits: [] },
  { name: 'Allure semi-marathon', from: 0.8, to: 0.85, splits: [] },
  { name: 'Seuil, allure 10 km', from: 0.85, to: 0.9, splits: [2000] },
  { name: 'Allure 5 km', from: 0.9, to: 0.95, splits: [400, 800] },
  { name: 'VMA, fractionné court', from: 0.95, to: 1.05, splits: [200, 400] },
] as const;

/** A 6-minute run test: the distance in metres divided by 100 gives VMA in km/h. */
export function vmaFromSixMinutes(metres: number): number {
  return metres / 100;
}

/** Seconds per kilometre at a speed in km/h. */
export function paceSecondsPerKm(kmh: number): number {
  return 3600 / kmh;
}

/** « 5:07 »: minutes and seconds, rounded to the second. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** « 5:07 /km ». */
export function formatPace(secondsPerKm: number): string {
  return `${formatDuration(secondsPerKm)} /km`;
}

export type Split = { metres: number; time: [string, string] };
export type PaceRow = {
  name: string;
  share: [number, number];
  kmh: [number, number];
  pace: [string, string];
  splits: Split[];
};

/** Each intensity's speed, pace and track splits for a VMA; slower bound first. */
export function pacesFromVma(vma: number): PaceRow[] {
  return VMA_INTENSITIES.map(({ name, from, to, splits }) => {
    const kmh: [number, number] = [vma * from, vma * to];
    return {
      name,
      share: [from, to],
      kmh,
      pace: [formatPace(paceSecondsPerKm(kmh[0])), formatPace(paceSecondsPerKm(kmh[1]))],
      splits: splits.map((metres) => ({
        metres,
        time: [formatDuration((metres * 3.6) / kmh[0]), formatDuration((metres * 3.6) / kmh[1])],
      })),
    };
  });
}

/** VMAs the reference table lists, in km/h: from a beginner's 10 to a trained runner's 22. */
export const VMA_TABLE_SPEEDS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22] as const;

/**
 * The « tableau VMA » runners search for: one row per VMA, each intensity as its pace range,
 * slow end first (« 6:00–5:08 »), computed like the calculator so both always agree.
 */
export function vmaPaceTable(
  speeds: readonly number[] = VMA_TABLE_SPEEDS,
): { vma: number; paces: string[] }[] {
  return speeds.map((vma) => ({
    vma,
    paces: pacesFromVma(vma).map(({ pace }) => pace.map((p) => p.replace(' /km', '')).join('–')),
  }));
}

/** Maximum heart rate estimated from age (Tanaka, 2001): 208 − 0.7 × age. */
export function estimatedMaxHr(age: number): number {
  return Math.round(208 - 0.7 * age);
}

/** The three zone methods of the app (ADR-165). */
export type HrMethod = 'max' | 'reserve' | 'threshold';

export type HrInputs = { maxHr: number; restingHr: number; lthr: number };

export type HrRow = {
  name: string;
  short: string;
  /** Bounds in % of the method's reference; null above Z5. */
  pct: [number, number | null];
  /** Bounds in bpm; null where the zone is open (below Z1 or above Z5 without a max HR). */
  bpm: [number | null, number | null];
};

/** The reference a percentage applies to, and what it is added to. */
function scale(method: HrMethod, { maxHr, restingHr, lthr }: HrInputs) {
  if (method === 'reserve') {
    return { offset: restingHr, ref: maxHr - restingHr, bounds: HR_PERCENT_ZONE_BOUNDS };
  }
  if (method === 'max') {
    return { offset: 0, ref: maxHr, bounds: HR_PERCENT_ZONE_BOUNDS };
  }
  return { offset: 0, ref: lthr, bounds: LTHR_ZONE_BOUNDS };
}

/** A bound in bpm, rounded as the app's activity analysis rounds it. */
export function hrBound(method: HrMethod, inputs: HrInputs, pct: number): number {
  const { offset, ref } = scale(method, inputs);
  return Math.round(offset + (ref * pct) / 100);
}

/**
 * The five zones of a method, with the app's bounds. Z1 starts at rest for the reserve and is
 * open below otherwise; Z5 ends at max HR when it is known.
 */
export function hrZones(method: HrMethod, inputs: HrInputs): HrRow[] {
  const { bounds } = scale(method, inputs);
  const knownMax = Number.isFinite(inputs.maxHr) ? inputs.maxHr : null;
  return HR_ZONE_NAMES.map((name, i) => {
    const from = bounds[i] as number;
    const to = bounds[i + 1];
    const floor = method === 'reserve' ? inputs.restingHr : null;
    const low = i === 0 ? floor : hrBound(method, inputs, from);
    const high = to === null ? knownMax : hrBound(method, inputs, to);
    return { name, short: `Z${i + 1}`, pct: [from, to], bpm: [low, high] };
  });
}

/** The race a time was run on; distances as the app's predictor uses them. */
export const RACE_DISTANCES = [
  { value: '5', label: '5 km', metres: 5000 },
  { value: '10', label: '10 km', metres: 10000 },
  { value: 'semi', label: 'Semi', metres: 21097 },
  { value: 'marathon', label: 'Marathon', metres: 42195 },
] as const;

export { RIEGEL_EXPONENT };

/** « 45:00 » or « 1:45:00 » in seconds; anything else is NaN. */
export function parseDuration(text: string): number {
  const parts = text.trim().split(/[:h']/).filter(Boolean).map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
    return NaN;
  }
  if (parts.slice(1).some((n) => n > 59)) {
    return NaN;
  }
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** « 3:27:01 », or « 21:35 » under an hour. */
export function formatRaceTime(seconds: number): string {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const rest = formatDuration(total % 3600).padStart(5, '0');
  return hours > 0 ? `${hours}:${rest}` : formatDuration(total);
}

/** The app's own prediction (Riegel, the reference race as the only effort). */
export function predictRaces(metres: number, seconds: number) {
  return predictRunRaces([], [{ meters: metres, seconds }]);
}

export type { PredictionConfidence };

/** A pace between 2:30 and 12:00 per km: anything else is a typo, not a runner. */
export function plausibleRace(metres: number, seconds: number): boolean {
  const pace = seconds / (metres / 1000);
  return inRange(metres, LIMITS.raceMetres) && pace >= 150 && pace <= 720;
}

/** Easy running as a share of max heart rate, the range the guides give. */
const EASY_HR_SHARE = [0.65, 0.75] as const;

/** Easy running's pace and heart rate, slow end first; each null without its input. */
export function easyEffort({ vma, maxHr }: { vma: number | null; maxHr: number | null }): {
  pace: string | null;
  heartRate: string | null;
} {
  const [slow, fast] = vma === null ? [] : pacesFromVma(vma)[0].pace;
  const [low, high] = EASY_HR_SHARE.map((share) => Math.round((maxHr ?? 0) * share));
  return {
    pace: slow && fast ? `${slow.replace(' /km', '')} à ${fast}` : null,
    heartRate: maxHr === null ? null : `${low} à ${high} bpm`,
  };
}

/** Inputs a person can plausibly type; anything else shows no result instead of a wrong one. */
export const LIMITS = {
  vma: [8, 26],
  sixMinutes: [800, 2600],
  age: [12, 90],
  maxHr: [120, 230],
  restingHr: [30, 110],
  lthr: [100, 215],
  raceMetres: [1000, 50000],
} as const;

export function inRange(value: number, [min, max]: readonly [number, number]): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}
