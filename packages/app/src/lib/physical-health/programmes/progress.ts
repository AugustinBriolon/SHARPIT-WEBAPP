/**
 * Where an athlete stands in a programme (ADR-232), read from what they said of the zone and never
 * from the calendar alone: a pain that is not settled does not move on because a month went by.
 * Pure: no I/O, no React.
 */

import { momentAlarm, type ZoneCheckin } from '@sharpit/app/lib/physical-health/zone-follow-up';
import type { PhaseKey, RehabProgramme } from './catalog';

const DAY_MS = 86_400_000;
const PHASES: readonly PhaseKey[] = ['calm', 'rebuild', 'return'];

/**
 * From this level the app proposes no exercise, only someone to see. The pain-monitoring model
 * accepts up to 5/10 during effort (Silbernagel 2007); its margin is ours, a physiotherapist's
 * review is owed.
 */
export const EXERCISE_CEILING = 6;
/** The programmes' own rule for moving on: a week at 3/10 or less, without rising. */
const SETTLED_CEILING = 3;
const RETURN_CEILING = 2;
const STEADY_DAYS = 7;
/** Weeks before a stiffness or a build moves from loosening to strength, then to upkeep. */
const LOOSEN_WEEKS = 4;
const STRENGTHEN_WEEKS = 8;

export type ProgrammeZone = {
  severity: number | null;
  functionalImpact?: string | null;
  checkins?: readonly ZoneCheckin[];
  /** The furthest phase the athlete said they were ready for (ADR-238). */
  programmePhase?: string | null;
};

type Reading = { at: number; severity: number };

const time = (date: Date | string) => new Date(date).getTime();

function readingsOf(zone: ProgrammeZone, now: Date): Reading[] {
  return (zone.checkins ?? [])
    .flatMap(({ date, severity }) => (severity === null ? [] : [{ at: time(date), severity }]))
    .filter(({ at }) => at <= now.getTime())
    .sort((a, b) => a.at - b.at);
}

/** Too sore, stopped by it, or sore at rest: someone to see, no exercise. */
export function isTooSore(zone: ProgrammeZone, now: Date): boolean {
  const last = readingsOf(zone, now).at(-1)?.severity ?? zone.severity ?? 0;
  return (
    last >= EXERCISE_CEILING ||
    zone.functionalImpact === 'STOPPED' ||
    momentAlarm(zone.checkins, now) !== null
  );
}

/** A pain's phase: each step takes a week of readings under its ceiling; a flare steps back. */
function painPhase(readings: readonly Reading[], startedAt: Date): PhaseKey {
  let phase = 0;
  let steadySince: number | null = null;
  // Readings before the start count: a pain already quiet for weeks does not start over.
  const from = startedAt.getTime() - 3 * STEADY_DAYS * DAY_MS;
  for (const { at, severity } of readings.filter((reading) => reading.at >= from)) {
    const ceiling = phase === 0 ? SETTLED_CEILING : RETURN_CEILING;
    if (severity > SETTLED_CEILING) {
      phase = Math.max(0, phase - 1);
      steadySince = null;
    } else if (severity > ceiling) {
      steadySince = null;
    } else if (steadySince === null) {
      steadySince = at;
    } else if (at - steadySince >= STEADY_DAYS * DAY_MS && phase < PHASES.length - 1) {
      phase += 1;
      steadySince = at;
    }
  }
  // What came before the start opens the second phase at most: the last one brings impact back.
  const last = readings.at(-1);
  const isNew = !last || last.at <= startedAt.getTime();
  return PHASES[isNew ? Math.min(phase, 1) : phase];
}

function timedPhase(startedAt: Date, now: Date): PhaseKey {
  const weeks = (now.getTime() - startedAt.getTime()) / (7 * DAY_MS);
  if (weeks < LOOSEN_WEEKS) {
    return 'calm';
  }
  return weeks < STRENGTHEN_WEEKS ? 'rebuild' : 'return';
}

/** How far the athlete said they could go: the first phase until they say more. */
const confirmedRank = (zone: ProgrammeZone) =>
  Math.max(0, PHASES.indexOf((zone.programmePhase ?? 'calm') as PhaseKey));

/**
 * A quiet pain opens a phase, it does not start it: what the leg can do is asked too, and only the
 * athlete can answer (ADR-238). A flare still steps back by itself.
 */
export function currentPhase(
  programme: RehabProgramme,
  zone: ProgrammeZone,
  startedAt: Date,
  now: Date,
): PhaseKey {
  if (programme.nature !== 'pain') {
    return timedPhase(startedAt, now);
  }
  const open = PHASES.indexOf(painPhase(readingsOf(zone, now), startedAt));
  return PHASES[Math.min(open, confirmedRank(zone))];
}

/** The phase the pain has opened and the athlete has not confirmed yet, one step at a time. */
export function phaseToConfirm(
  programme: RehabProgramme,
  zone: ProgrammeZone,
  startedAt: Date,
  now: Date,
): PhaseKey | null {
  if (programme.nature !== 'pain') {
    return null;
  }
  const open = PHASES.indexOf(painPhase(readingsOf(zone, now), startedAt));
  const confirmed = confirmedRank(zone);
  return open > confirmed ? PHASES[confirmed + 1] : null;
}

/** Weeks of a programme without the pain coming down: the time to have it looked at. */
export function isNotWorking(
  programme: RehabProgramme,
  zone: ProgrammeZone,
  startedAt: Date,
  now: Date,
): boolean {
  if (
    programme.nature !== 'pain' ||
    now.getTime() - startedAt.getTime() < programme.giveUpWeeks * 7 * DAY_MS
  ) {
    return false;
  }
  const readings = readingsOf(zone, now);
  const before = readings.filter(({ at }) => at <= startedAt.getTime()).at(-1) ?? readings[0];
  const last = readings.at(-1);
  return !!before && !!last && last.severity > 1 && last.severity >= before.severity;
}
