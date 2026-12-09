/** Key preparation dates counted back from race day, in whole weeks. Dates are YYYY-MM-DD, UTC. */
export type RaceMilestones = { start: string; lastLongSession: string; taper: string };

const WEEK_MS = 7 * 86_400_000;

function weeksBefore(raceDay: string, weeks: number): string {
  return new Date(Date.parse(`${raceDay}T00:00:00Z`) - weeks * WEEK_MS).toISOString().slice(0, 10);
}

/** Specific build, last long session (3 weeks out) and taper (2 weeks out) for a race. */
export function raceMilestones(raceDay: string, buildWeeks: number): RaceMilestones {
  return {
    start: weeksBefore(raceDay, buildWeeks),
    lastLongSession: weeksBefore(raceDay, 3),
    taper: weeksBefore(raceDay, 2),
  };
}

const FRENCH_DAY = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** « 14 février 2027 » from 2027-02-14. */
export const frenchDay = (isoDay: string) => FRENCH_DAY.format(new Date(`${isoDay}T00:00:00Z`));
