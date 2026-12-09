/** Training intensities as a share of VMA (maximal aerobic speed), as French coaching uses them. */
export const VMA_INTENSITIES = [
  { name: 'Endurance fondamentale', from: 0.6, to: 0.7 },
  { name: 'Allure marathon', from: 0.75, to: 0.8 },
  { name: 'Allure semi-marathon', from: 0.8, to: 0.85 },
  { name: 'Seuil, allure 10 km', from: 0.85, to: 0.9 },
  { name: 'Allure 5 km', from: 0.9, to: 0.95 },
  { name: 'VMA, fractionné court', from: 0.95, to: 1.05 },
] as const;

/** Heart-rate zones as a share of heart-rate reserve (Karvonen). */
export const HR_ZONES = [
  { name: 'Zone 1 · récupération', from: 0.5, to: 0.6 },
  { name: 'Zone 2 · endurance fondamentale', from: 0.6, to: 0.7 },
  { name: 'Zone 3 · tempo', from: 0.7, to: 0.8 },
  { name: 'Zone 4 · seuil', from: 0.8, to: 0.9 },
  { name: 'Zone 5 · VMA', from: 0.9, to: 1 },
] as const;

/** A 6-minute run test: the distance in metres divided by 100 gives VMA in km/h. */
export function vmaFromSixMinutes(metres: number): number {
  return metres / 100;
}

/** Seconds per kilometre at a speed in km/h. */
export function paceSecondsPerKm(kmh: number): number {
  return 3600 / kmh;
}

/** « 5:07 /km »: minutes and seconds, rounded to the second. */
export function formatPace(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /km`;
}

export type PaceRow = { name: string; kmh: [number, number]; pace: [string, string] };

/** Each intensity's speed range and pace range for a VMA; the faster pace is the higher speed. */
export function pacesFromVma(vma: number): PaceRow[] {
  return VMA_INTENSITIES.map(({ name, from, to }) => ({
    name,
    kmh: [vma * from, vma * to],
    pace: [formatPace(paceSecondsPerKm(vma * from)), formatPace(paceSecondsPerKm(vma * to))],
  }));
}

/** Maximum heart rate estimated from age (Tanaka, 2001): 208 − 0.7 × age. */
export function estimatedMaxHr(age: number): number {
  return Math.round(208 - 0.7 * age);
}

export type HrRow = { name: string; bpm: [number, number] };

/** Karvonen zones: resting HR plus a share of the reserve (max − resting). */
export function karvonenZones(maxHr: number, restingHr: number): HrRow[] {
  const reserve = maxHr - restingHr;
  return HR_ZONES.map(({ name, from, to }) => ({
    name,
    bpm: [Math.round(restingHr + from * reserve), Math.round(restingHr + to * reserve)],
  }));
}

/** Inputs a person can plausibly type; anything else shows no result instead of a wrong one. */
export const LIMITS = {
  vma: [8, 26],
  sixMinutes: [800, 2600],
  age: [12, 90],
  maxHr: [120, 230],
  restingHr: [30, 110],
} as const;

export function inRange(value: number, [min, max]: readonly [number, number]): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}
