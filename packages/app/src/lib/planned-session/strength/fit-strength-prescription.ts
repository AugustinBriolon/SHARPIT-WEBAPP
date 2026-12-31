import {
  canDoWith,
  gearLabel,
  libraryExercise,
  maxLoadKg,
  nearestExercises,
  type StrengthGear,
} from '@sharpit/app/lib/exercises/library';
import { movementById } from '@sharpit/app/lib/exercises/movement-taxonomy';
import { normalizeExerciseKey } from '@sharpit/app/lib/exercises/normalize';
import { programmeExerciseNamed } from '@sharpit/app/lib/physical-health/programmes/catalog';
import type {
  CoachStrengthPrescription,
  StrengthPrescription,
} from '@sharpit/app/lib/planned-session/strength/strength-prescription';

type CoachSet = CoachStrengthPrescription['sets'][number];
type Fitted = { set: CoachSet } | { problem: string };

/**
 * A session the coach wrote, held to the exercise library and to the athlete's gear (ADR-252): each
 * exercise takes its library name, picture and movement, and a session with a name nobody knows or
 * gear the athlete lacks is refused, with what to write instead.
 *
 * `kept`: the session being changed. What it already holds from elsewhere (picked by the athlete in
 * the full catalog) stays as it is.
 */
export function fitStrengthPrescription(
  prescription: CoachStrengthPrescription,
  gear: StrengthGear | null,
  kept: StrengthPrescription | null = null,
): { prescription: CoachStrengthPrescription } | { error: string } {
  const available = prescription.atGym ? { gym: true, owned: [] } : gear;
  const fitted = prescription.sets.map((set) => fitSet(set, available, kept));
  const problems = fitted.flatMap((entry) => ('problem' in entry ? [entry.problem] : []));
  if (problems.length > 0) {
    return {
      error: `Séance non enregistrée. ${problems.join(' ')} Réécris la séance avec les noms exacts de « Exercices possibles ».`,
    };
  }
  return {
    prescription: {
      ...prescription,
      sets: fitted.flatMap((entry) => ('set' in entry ? [entry.set] : [])),
    },
  };
}

/** Neither repetitions nor seconds: a hold whose length was left out. */
const DEFAULT_HOLD_SEC = 30;

function fitSet(
  written: CoachSet,
  gear: StrengthGear | null,
  kept: StrengthPrescription | null,
): Fitted {
  const set =
    written.reps === 0 && !written.durationSec
      ? { ...written, durationSec: DEFAULT_HOLD_SEC }
      : written;
  const exercise = libraryExercise(set.exercise);
  if (exercise) {
    if (gear && !canDoWith(exercise, gear)) {
      return {
        problem: `« ${exercise.name} » demande : ${gearLabel(exercise)}, que l'athlète n'a pas.${instead(set.exercise, gear)}`,
      };
    }
    const most = gear && maxLoadKg(exercise, gear);
    if (most && set.weightKg && set.weightKg > most) {
      return {
        problem: `« ${exercise.name} » à ${set.weightKg} kg dépasse l'haltère le plus lourd de l'athlète (${most} kg). Écris ${most} kg et ajoute des répétitions, ou une descente en 3 s.`,
      };
    }
    const movement = movementById(exercise.movement);
    return {
      set: {
        ...set,
        exercise: exercise.name,
        exerciseCatalogId: exercise.catalogId,
        intent: movement?.intent ?? set.intent,
        pattern: movement ? movement.pattern : set.pattern,
      },
    };
  }
  const known = keptExercise(set.exercise, kept) ?? programmeExerciseNamed(set.exercise) ?? null;
  return known
    ? { set: { ...set, exerciseCatalogId: known.catalogId } }
    : { problem: `« ${set.exercise} » n'existe pas.${instead(set.exercise, gear)}` };
}

function keptExercise(label: string, kept: StrengthPrescription | null) {
  const key = normalizeExerciseKey(label);
  const same = kept?.sets.find((set) => normalizeExerciseKey(set.exercise) === key);
  return same ? { catalogId: same.exerciseCatalogId ?? null } : null;
}

function instead(label: string, gear: StrengthGear | null): string {
  const names = nearestExercises(label, gear);
  return names.length > 0 ? ` À la place : ${names.join(', ')}.` : '';
}
