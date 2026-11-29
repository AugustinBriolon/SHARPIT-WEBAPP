/**
 * How heavy a session was for this athlete: its load against the chronic training load (CTL,
 * the athlete's usual daily load) on the eve of the session. CTL is a daily average, so a
 * ratio of 1 is a usual day's work.
 */

export type LoadImpactBand = 'LIGHT' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';

export type LoadImpact = {
  /** The session's load over the usual daily load, rounded to 0.1. */
  readonly ratio: number;
  /** The usual daily load it was read against. */
  readonly ctl: number;
  readonly band: LoadImpactBand;
};

/** Under it the history is too thin for « usual » to mean anything. */
const MIN_CTL = 5;

export function loadImpactBand(ratio: number): LoadImpactBand {
  if (ratio < 0.8) {
    return 'LIGHT';
  }
  if (ratio < 1.3) {
    return 'MODERATE';
  }
  if (ratio < 2) {
    return 'HIGH';
  }
  return 'VERY_HIGH';
}

/**
 * @param points the PMC by training day (`YYYY-MM-DD`), oldest first
 * @param sessionDay the session's training day: its own load is in that day's CTL, so the
 *   day before is read
 */
export function computeLoadImpact(
  load: number | null | undefined,
  points: ReadonlyArray<{ date: string; ctl: number }>,
  sessionDay: string,
): LoadImpact | null {
  if (typeof load !== 'number' || !Number.isFinite(load) || load <= 0) {
    return null;
  }
  const eve = [...points].reverse().find((point) => point.date < sessionDay);
  if (!eve || !Number.isFinite(eve.ctl) || eve.ctl < MIN_CTL) {
    return null;
  }
  const ratio = Math.round((load / eve.ctl) * 10) / 10;
  return { ratio, ctl: Math.round(eve.ctl), band: loadImpactBand(ratio) };
}
