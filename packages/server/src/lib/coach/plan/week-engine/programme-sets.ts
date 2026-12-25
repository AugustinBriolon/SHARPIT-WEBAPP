import {
  exerciseZoneConflict,
  zonesWithStrategy,
  type ZoneCondition,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import {
  programmeById,
  type ProgrammeExercise,
} from '@sharpit/app/lib/physical-health/programmes/catalog';
import { currentPhase, isTooSore } from '@sharpit/app/lib/physical-health/programmes/progress';
import { getExerciseMediaByCatalogId } from '@sharpit/app/lib/exercises/resolve';
import type { AthleteLocale } from '@sharpit/shared/locale';
import type { EngineStrengthSet } from './session-library';

/** What one zone takes of a session, and all of them together: the session stays the athlete's. */
const PER_ZONE = 2;
const PER_SESSION = 3;

const toSet = (
  exercise: ProgrammeExercise,
  isGentle: boolean,
  locale: AthleteLocale,
): EngineStrengthSet => ({
  exercise: exercise.name[locale],
  exerciseCatalogId: exercise.catalogId ?? undefined,
  intent: isGentle ? 'MOBILITY' : 'STRENGTH',
  pattern: null,
  sets: exercise.sets,
  reps: exercise.reps ?? 0,
  durationSec: exercise.seconds,
  perSide: exercise.perSide,
  weightKg: null,
  restMode: 'lap',
  restSec: null,
  notes: exercise.cue[locale],
});

/**
 * The exercises a session gives to the programmes the athlete follows (ADR-232): those of the
 * phase they are in, or the gentle first ones on a mobility day. An exercise that loads another
 * zone being protected is left out, and a zone too sore to be exercised gets nothing.
 */
export function programmeSets(
  conditions: readonly ZoneCondition[],
  { role, now, locale }: { role: 'strength' | 'mobility'; now: Date; locale: AthleteLocale },
): EngineStrengthSet[] {
  const sets = conditions.flatMap((zone) => {
    const programme = programmeById(zone.programmeId);
    const health = { ...zone, severity: zone.severity ?? null };
    if (!programme || programme.referral || zone.status === 'RESOLVED' || isTooSore(health, now)) {
      return [];
    }
    const startedAt = new Date(zone.programmeStartedAt ?? now);
    const key = role === 'mobility' ? 'calm' : currentPhase(programme, health, startedAt, now);
    const others = zonesWithStrategy(
      conditions.filter((other) => other !== zone),
      ['protect'],
      now,
    );
    const loadsAnother = ({ catalogId }: ProgrammeExercise) => {
      const media = getExerciseMediaByCatalogId(catalogId);
      return !media || !!exerciseZoneConflict({ groups: [media.bodyPart], loads: true }, others);
    };
    return (programme.phases.find((phase) => phase.key === key)?.exercises ?? [])
      .filter((exercise) => !loadsAnother(exercise))
      .slice(0, PER_ZONE)
      .map((exercise) => toSet(exercise, key === 'calm', locale));
  });
  const named = new Map(sets.map((set) => [set.exerciseCatalogId, set]));
  return [...named.values()].slice(0, PER_SESSION);
}

/** They take the place of the session's last stretches, so it does not grow longer for them. */
export function withProgrammes(
  sets: EngineStrengthSet[],
  added: EngineStrengthSet[],
): EngineStrengthSet[] {
  const stretches = sets.filter(({ intent }) => intent === 'MOBILITY').slice(1);
  const given = new Set(stretches.slice(-added.length || stretches.length));
  return added.length === 0 ? sets : [...sets.filter((set) => !given.has(set)), ...added];
}
