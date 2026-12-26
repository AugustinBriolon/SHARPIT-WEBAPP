/** A programme as the app shows it, in the athlete's language (ADR-232). Pure. */

import { getExerciseMediaByCatalogId } from '@sharpit/app/lib/exercises/resolve';
import type { AthleteLocale } from '@sharpit/shared/locale';
import type { Localised, PhaseKey, RehabProgramme } from './catalog';
import {
  currentPhase,
  isNotWorking,
  isTooSore,
  phaseToConfirm,
  type ProgrammeZone,
} from './progress';

export type V1ProgrammeExercise = {
  name: string;
  cue: string;
  catalogId: string | null;
  thumbUrl: string | null;
  gifUrl: string | null;
  sets: number;
  reps: number | null;
  seconds: number | null;
  perSide: boolean;
};

export type V1Programme = {
  id: string;
  name: string;
  nature: 'pain' | 'mobility' | 'trait';
  /** What can honestly be expected. */
  verdict: string;
  selfCheck: string | null;
  /** Read before starting: any of these goes to a doctor now, or soon. */
  urgent: string[];
  consult: string[];
  weeks: number[];
  startedAt: string | null;
  phaseKey: PhaseKey;
  /** The next phase, open but waiting for the athlete to say they can do what it takes (ADR-238). */
  toConfirm: { key: PhaseKey; title: string } | null;
  /** Empty when someone must be seen first. */
  phases: {
    key: PhaseKey;
    title: string;
    goal: string;
    nextWhen: string;
    perWeek: number;
    exercises: V1ProgrammeExercise[];
  }[];
  /** Why no exercise is given, or why to stop counting on them: `referral`, `too-sore`, `not-working`. */
  seeSomeone: 'referral' | 'too-sore' | 'not-working' | null;
  training: { run: string; bike: string; swim: string; strength: string };
  sources: { title: string; url: string }[];
};

function seeSomeone(
  programme: RehabProgramme,
  zone: ProgrammeZone,
  startedAt: Date | null,
  now: Date,
): V1Programme['seeSomeone'] {
  if (programme.referral) {
    return 'referral';
  }
  if (isTooSore(zone, now)) {
    return 'too-sore';
  }
  return startedAt && isNotWorking(programme, zone, startedAt, now) ? 'not-working' : null;
}

function nextToConfirm(
  programme: RehabProgramme,
  zone: ProgrammeZone,
  startedAt: Date | null,
  now: Date,
) {
  const key = startedAt && phaseToConfirm(programme, zone, startedAt, now);
  return programme.phases.find((phase) => phase.key === key) ?? null;
}

export function presentProgramme(
  programme: RehabProgramme,
  zone: ProgrammeZone,
  { startedAt, now, locale }: { startedAt: Date | null; now: Date; locale: AthleteLocale },
): V1Programme {
  const say = <T>(text: Localised<T>) => text[locale];
  const see = seeSomeone(programme, zone, startedAt, now);
  const phases = see === 'referral' || see === 'too-sore' ? [] : programme.phases;
  const next = phases.length > 0 ? nextToConfirm(programme, zone, startedAt, now) : null;
  return {
    id: programme.id,
    name: say(programme.name),
    nature: programme.nature,
    verdict: say(programme.verdict),
    selfCheck: programme.selfCheck && say(programme.selfCheck),
    urgent: say(programme.urgent),
    consult: say(programme.consult),
    weeks: programme.weeks,
    startedAt: startedAt?.toISOString() ?? null,
    phaseKey: currentPhase(programme, zone, startedAt ?? now, now),
    toConfirm: next && { key: next.key, title: say(next.title) },
    phases: phases.map((phase) => ({
      key: phase.key,
      title: say(phase.title),
      goal: say(phase.goal),
      nextWhen: say(phase.nextWhen),
      perWeek: phase.perWeek,
      exercises: phase.exercises.map(({ name, cue, catalogId, ...dose }) => {
        const media = getExerciseMediaByCatalogId(catalogId);
        return {
          ...dose,
          name: say(name),
          cue: say(cue),
          catalogId,
          thumbUrl: media?.thumbUrl ?? null,
          gifUrl: media?.gifUrl ?? null,
        };
      }),
    })),
    seeSomeone: see,
    training: {
      run: say(programme.training.run),
      bike: say(programme.training.bike),
      swim: say(programme.training.swim),
      strength: say(programme.training.strength),
    },
    sources: programme.sources.map(({ title, url }) => ({ title, url })),
  };
}
