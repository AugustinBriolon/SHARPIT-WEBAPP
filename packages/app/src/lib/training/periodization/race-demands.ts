/**
 * What a race asks of the weeks before it. The macro-plan climbs toward these figures instead
 * of carrying the athlete's current load to race day (ADR-133).
 *
 * Only formats with a sourced figure are listed; any other race keeps the load-relative plan.
 */
export interface RaceDemands {
  /** Weekly training hours of the heaviest weeks, at the end of the specific phase. */
  peakWeeklyHours: number;
  /** Longest ride and run to have done before the taper, in hours; null when the race has none. */
  longRideHours: number | null;
  longRunHours: number | null;
}

/**
 * shortcut: one figure per format, whatever the target time or the athlete's own ceiling; read
 * the declared weekly hours once the profile holds them.
 */
const DEMANDS: readonly { format: RegExp; demands: RaceDemands }[] = [
  {
    // Age-group finisher around 12 h: 10–16 h a week at peak, the long ride built to 5–6 h over
    // the last 6–8 weeks, the long run capped at 2.5–3 h (220 Triathlon, Purple Patch,
    // Triathlete). The middle of each range, the low end for the long sessions. « Ironman 70.3 »
    // is the half distance: only the bare name is the full one.
    format: /triathlon\s+xxl\b|\bironman\b(?!\s*70)/i,
    demands: { peakWeeklyHours: 13, longRideHours: 5, longRunHours: 2.5 },
  },
  {
    // Published half-distance plans (TrainingPeaks, first-timer to intermediate): 6–10 h and
    // 9–13.5 h a week, longest ride 3–4 h, longest run 1 h 40–2 h 20.
    format: /triathlon\s+l\b|\b70\.3\b/i,
    demands: { peakWeeklyHours: 10, longRideHours: 3.5, longRunHours: 2 },
  },
  {
    // Published Olympic-distance plans (80/20, level 1): 6–9.5 h a week, longest ride 2 h 30,
    // longest run 1 h 45; the run is kept under it, a 10 km being raced.
    format: /triathlon\s+m\b/i,
    demands: { peakWeeklyHours: 8, longRideHours: 2.5, longRunHours: 1.5 },
  },
  {
    // Over 65 km a week went with a faster marathon (Fokkema et al. 2020, 441 runners); 92 plans
    // put the middle peak at 65–90 km (Knopp et al. 2024). About 6 h 30 at an amateur's pace.
    format: /(?<!semi[-\s])\bmarathon\b/i,
    demands: { peakWeeklyHours: 6.5, longRideHours: null, longRunHours: 2.5 },
  },
  {
    // Over 32 km a week and a long run of 21 km went with a faster half (Fokkema et al. 2020).
    format: /\bsemi[-\s]?marathon\b/i,
    demands: { peakWeeklyHours: 5, longRideHours: null, longRunHours: 1.75 },
  },
];

/** `raceFormat` as goals store it (« Triathlon XXL », « Ironman », « Trail · 42 km »). */
export function raceDemandsFor(raceFormat: string | null | undefined): RaceDemands | null {
  return DEMANDS.find(({ format }) => format.test(raceFormat ?? ''))?.demands ?? null;
}

/**
 * The longest taper a race deserves, in weeks (Bosquet et al. 2007: two weeks do best overall):
 * three for the longest races, two up to the half distances, one for a 10 km or a sprint, which a
 * long rest only blunts.
 */
export function taperWeeksFor(raceFormat: string | null | undefined): number {
  const format = raceFormat ?? '';
  if (/triathlon\s+(xs|s)\b|^\s*(5|10)\s*km\b/i.test(format)) {
    return 1;
  }
  const isLong = (raceDemandsFor(format)?.longRunHours ?? 3) >= 2;
  return isLong ? 3 : 2;
}
