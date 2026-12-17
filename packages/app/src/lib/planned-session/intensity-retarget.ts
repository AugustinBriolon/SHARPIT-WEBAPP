import type { SessionIntensity } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import { intensityLabels } from '@sharpit/app/lib/planned-session/sessions';
import {
  shapeStrengthSet,
  type StrengthPrescription,
} from '@sharpit/app/lib/planned-session/strength/strength-prescription';

/**
 * How hard a strength session is at each intensity, relative to its top: the load lifted and the
 * number of sets. A session moved from one intensity to another keeps its exercises and reps and
 * scales these two by the ratio — a recovery circuit pushed to endurance gets heavier and longer,
 * not only a new word on top.
 */
const STRENGTH_PROFILE: Record<SessionIntensity, { load: number; sets: number }> = {
  RECOVERY: { load: 0.6, sets: 0.7 },
  ENDURANCE: { load: 0.75, sets: 0.85 },
  TEMPO: { load: 0.85, sets: 1 },
  THRESHOLD: { load: 0.92, sets: 1 },
  VO2MAX: { load: 1, sets: 1 },
  RACE: { load: 1, sets: 1 },
};

const MAX_SETS = 10;

/** The most a load goes up in one go: the ACSM's progression is 2 to 10 %. */
const MAX_LOAD_STEP_UP = 1.1;

/** Plates come in 0.5 kg steps at the smallest. */
function roundLoad(kg: number): number {
  return Math.max(0.5, Math.round(kg * 2) / 2);
}

/**
 * The same strength session at another intensity. Mobility holds and bodyweight moves keep their
 * shape (they carry no load and are not made harder by repetition); the rest scale sets and load.
 * Null when there is nothing to change.
 */
export function retargetStrengthPrescription(input: {
  prescription: StrengthPrescription;
  from: SessionIntensity | null;
  to: SessionIntensity | null;
}): StrengthPrescription | null {
  const { from, to } = input;
  if (!from || !to || from === to) {
    return null;
  }
  const loadRatio = Math.min(
    MAX_LOAD_STEP_UP,
    STRENGTH_PROFILE[to].load / STRENGTH_PROFILE[from].load,
  );
  const setsRatio = STRENGTH_PROFILE[to].sets / STRENGTH_PROFILE[from].sets;

  const sets = input.prescription.sets.map((set) => {
    const shaped = shapeStrengthSet(set);
    if (shaped.intent === 'MOBILITY') {
      return set;
    }
    return {
      ...set,
      sets: Math.min(MAX_SETS, Math.max(1, Math.round(set.sets * setsRatio))),
      weightKg: isSet(shaped.weightKg) ? roundLoad(shaped.weightKg * loadRatio) : set.weightKg,
    };
  });
  return { ...input.prescription, sets };
}

const isMobility = (set: StrengthPrescription['sets'][number]): boolean =>
  shapeStrengthSet(set).intent === 'MOBILITY';

/** What a strength session asks: its sets of work, mobility aside, and the kilos they move. */
export function strengthVolume(prescription: StrengthPrescription): {
  sets: number;
  tonnageKg: number;
} {
  return prescription.sets
    .filter((set) => !isMobility(set))
    .reduce(
      (volume, set) => {
        const shaped = shapeStrengthSet(set);
        const kilos = (shaped.weightKg ?? 0) * shaped.reps * set.sets * (shaped.perSide ? 2 : 1);
        return { sets: volume.sets + set.sets, tonnageKg: volume.tonnageKg + kilos };
      },
      { sets: 0, tonnageKg: 0 },
    );
}

/** Exercises that gain a set on a good day: volume goes up on the work that matters, not everywhere. */
const RAISED_EXERCISES = 3;

/**
 * One more set on the main exercises, at the same load and reps. Loaded ones first, then in the
 * session's order. Null for a session of mobility only, which has nothing to raise.
 */
export function addStrengthSets(
  prescription: StrengthPrescription,
): { prescription: StrengthPrescription; exercises: string[] } | null {
  const rank = (set: StrengthPrescription['sets'][number]): number =>
    isSet(shapeStrengthSet(set).weightKg) ? 0 : 1;
  const raised = prescription.sets
    .filter((set) => !isMobility(set) && set.sets < MAX_SETS)
    .sort((a, b) => rank(a) - rank(b) || a.order - b.order)
    .slice(0, RAISED_EXERCISES);
  if (raised.length === 0) {
    return null;
  }
  return {
    prescription: {
      ...prescription,
      sets: prescription.sets.map((set) =>
        raised.includes(set) ? { ...set, sets: set.sets + 1 } : set,
      ),
    },
    exercises: raised.map((set) => set.exercise),
  };
}

/** The same exercises with fewer sets and lighter loads; mobility and reps are kept. */
export function easeStrengthSets(
  prescription: StrengthPrescription,
  keep: { sets: number; load: number },
): StrengthPrescription {
  return {
    ...prescription,
    sets: prescription.sets.map((set) => {
      if (isMobility(set)) {
        return set;
      }
      const { weightKg } = shapeStrengthSet(set);
      return {
        ...set,
        sets: Math.max(1, Math.round(set.sets * keep.sets)),
        weightKg: isSet(weightKg) ? roundLoad(weightKg * keep.load) : set.weightKg,
      };
    }),
  };
}

/** Every way a session's text names an intensity, longest first so « récup » never eats « récupération ». */
const INTENSITY_WORDS: Record<SessionIntensity, string[]> = {
  RECOVERY: ['récupération', 'recuperation', 'récup', 'recup', 'recovery'],
  ENDURANCE: ['endurance'],
  TEMPO: ['tempo'],
  THRESHOLD: ['seuil', 'threshold'],
  VO2MAX: ['vo2 max', 'vo2max'],
  RACE: ['compétition', 'competition'],
};

/** The word inside a sentence (« 15 min récup »), where the long label would read heavy. */
export const INTENSITY_SHORT: Record<SessionIntensity, string> = {
  RECOVERY: 'récup',
  ENDURANCE: 'endurance',
  TEMPO: 'tempo',
  THRESHOLD: 'seuil',
  VO2MAX: 'VO2max',
  RACE: 'compétition',
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A session's title or free text with its old intensity named as the new one:
 * « Récupération 30min (10min échauffement - 15min recup - 5min retour au calme) » pushed to
 * endurance reads « Endurance 30min (10min échauffement - 15min endurance - 5min retour au calme) ».
 * The word that opens the text, or a part after « · », takes the full label, the others the short one. Text that never
 * names the old intensity — a name the athlete chose — comes back unchanged.
 */
export function renameIntensityInText(
  text: string | null,
  from: SessionIntensity | null,
  to: SessionIntensity | null,
): string | null {
  if (!text || !from || !to || from === to) {
    return text;
  }
  const words = INTENSITY_WORDS[from].map(escapeRegExp).join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${words})(?![\\p{L}\\p{N}])`, 'giu');
  return text.replace(pattern, (_match, _word, offset: number) =>
    /(^|·)\s*$/.test(text.slice(0, offset)) ? intensityLabels[to] : INTENSITY_SHORT[to],
  );
}
