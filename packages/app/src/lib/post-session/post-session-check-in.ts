/**
 * The one question asked after a session, and what the answer changes (ADR-153).
 *
 * The after-session pain reassessment already existed (`reassessment-due.ts`) but waited on the
 * activity screen, asked only about pains, and a worse reading only weighed at the next plan
 * check. This rule picks the question that goes out with the « Séance dans la boîte » push, the
 * four answers it can take from the notification, and when an answer should open « Ajuster le
 * planning » right away. Deterministic: the model never decides whether to ask or to adapt.
 *
 * Pure: no I/O, no React.
 */

import type { AthleteLocale } from '@sharpit/shared/locale';
import {
  reassessmentDue,
  type ReassessmentNote,
} from '@sharpit/app/lib/physical-health/reassessment-due';
import { PROTECT_SEVERITY } from '@sharpit/app/lib/physical-health/zone-follow-up';

/**
 * A notification offers four buttons, not a 0–10 slider. Each answer stands for a point of the
 * scale the zone's own check-in uses, so the reading lands in the same history: no symptom, a
 * light discomfort, a clear discomfort (the protect threshold), a pain.
 */
export const PAIN_ANSWERS = [
  { id: 'none', severity: 0 },
  { id: 'light', severity: 2 },
  { id: 'clear', severity: PROTECT_SEVERITY },
  { id: 'pain', severity: 8 },
] as const;

/**
 * The session feeling, on the stored words of `ACTIVITY_FEELING_SCALE`. Four buttons: « Très
 * bien » folds into « Bien » here — nothing downstream treats them differently, and the activity
 * screen keeps the full scale.
 */
export const FEELING_ANSWERS = [
  { id: 'good', feeling: 'Bien' },
  { id: 'okay', feeling: 'Correct' },
  { id: 'hard', feeling: 'Mal' },
  { id: 'very_hard', feeling: 'Très mal' },
] as const;

export type PainAnswerId = (typeof PAIN_ANSWERS)[number]['id'];
export type FeelingAnswerId = (typeof FEELING_ANSWERS)[number]['id'];

export type PostSessionCheckIn =
  | {
      kind: 'pain';
      activityId: string;
      noteId: string;
      noteTitle: string;
      question: string;
    }
  | {
      kind: 'feeling';
      activityId: string;
      question: string;
    };

export type CheckInSession = {
  activityId: string;
  /** When the session started: a reading from then on answers for it. */
  startedAt: Date | string;
  /** The stored feeling, null while the athlete has not said. */
  feeling: string | null;
  /** « ta course seuil » / « your threshold run », as the pushes name it. */
  name: string;
};

const QUESTIONS: Record<
  AthleteLocale,
  { pain: (zone: string, session: string) => string; feeling: (session: string) => string }
> = {
  fr: {
    pain: (zone, session) => `Et « ${zone} » après ${session} ?`,
    feeling: (session) => `Comment tu as senti ${session} ?`,
  },
  en: {
    pain: (zone, session) => `How is “${zone}” after ${session}?`,
    feeling: (session) => `How did ${session} feel?`,
  },
};

/**
 * The question owed for this session, or null. An open pain or injury that has no reading since
 * the session started comes first, worst first: it is what constrains training. Otherwise the
 * session's feeling, unless the athlete already gave it.
 */
export function choosePostSessionCheckIn(input: {
  session: CheckInSession;
  notes: readonly ReassessmentNote[];
  now: Date;
  locale: AthleteLocale;
}): PostSessionCheckIn | null {
  const { session, now, locale } = input;
  const [pain] = input.notes
    .map((note) => reassessmentDue({ note, lastRealisedSessionAt: session.startedAt, now }))
    .filter((due) => due?.trigger === 'after_session')
    .sort((a, b) => (b?.suggestedSeverity ?? 0) - (a?.suggestedSeverity ?? 0));
  if (pain) {
    return {
      kind: 'pain',
      activityId: session.activityId,
      noteId: pain.noteId,
      noteTitle: pain.noteTitle,
      question: QUESTIONS[locale].pain(pain.noteTitle, session.name),
    };
  }
  if (session.feeling !== null) {
    return null;
  }
  return {
    kind: 'feeling',
    activityId: session.activityId,
    question: QUESTIONS[locale].feeling(session.name),
  };
}

export function painAnswerSeverity(id: string): number | null {
  return PAIN_ANSWERS.find((answer) => answer.id === id)?.severity ?? null;
}

export function feelingAnswerValue(id: string): string | null {
  return FEELING_ANSWERS.find((answer) => answer.id === id)?.feeling ?? null;
}

/** What the athlete said about the session, as stored. */
export type PostSessionAnswers = {
  /** The zone read since the session started, with the reading before it (null if none). */
  pain: { title: string; before: number | null; after: number } | null;
  feeling: string | null;
};

const HARD_FEELINGS = new Set(['Mal', 'Très mal']);

/**
 * Whether the answers should open « Ajuster le planning » now, and what the coach is told. A
 * zone at the protect threshold, or a « Très mal », always does. A zone that got worse or a
 * « Mal » does only when a demanding session (key, or above endurance) is due in the next two
 * days — otherwise the next plan check is soon enough.
 */
export function postSessionAdaptFocus(input: {
  answers: PostSessionAnswers;
  /** As the pushes name it, « ta course seuil »; said back in the athlete's voice. */
  sessionName: string;
  nextDemanding: boolean;
  locale: AthleteLocale;
}): string | null {
  const { answers, nextDemanding, locale } = input;
  const words = FOCUS[locale];
  const sessionName = inAthleteVoice(input.sessionName, locale);
  const { pain } = answers;
  if (pain) {
    const worse = pain.before !== null && pain.after > pain.before;
    if (pain.after >= PROTECT_SEVERITY || (worse && nextDemanding)) {
      return words.pain(sessionName, pain.title, pain.after);
    }
  }
  const { feeling } = answers;
  if (feeling === 'Très mal' || (feeling !== null && HARD_FEELINGS.has(feeling) && nextDemanding)) {
    return words.feeling(sessionName, feeling === 'Très mal');
  }
  return null;
}

/** Said in the athlete's voice: this is what « Ajuster le planning » sends the coach. */
const FOCUS: Record<
  AthleteLocale,
  {
    pain: (session: string, zone: string, severity: number) => string;
    feeling: (session: string, veryHard: boolean) => string;
  }
> = {
  fr: {
    pain: (session, zone, severity) =>
      `Après ${session}, « ${zone} » est à ${severity}/10. ` +
      'Allège la suite de ma semaine pour la ménager, en gardant les séances clés si c’est raisonnable.',
    feeling: (session, veryHard) =>
      `J’ai trouvé ${session} ${veryHard ? 'très dure' : 'difficile'}. ` +
      'Allège les deux prochains jours sans surcharge, en gardant les séances clés si c’est raisonnable.',
  },
  en: {
    pain: (session, zone, severity) =>
      `After ${session}, “${zone}” is at ${severity}/10. ` +
      'Lighten the rest of my week to spare it, keeping the key sessions if that is reasonable.',
    feeling: (session, veryHard) =>
      `${capitalize(session)} felt ${veryHard ? 'very hard' : 'hard'}. ` +
      'Lighten the next two days, keeping the key sessions if that is reasonable.',
  },
};

/** « ta course seuil » → « ma course seuil »: the focus is the athlete speaking to the coach. */
export function inAthleteVoice(sessionName: string, locale: AthleteLocale): string {
  return locale === 'fr'
    ? sessionName.replace(/^ta /, 'ma ').replace(/^ton /, 'mon ').replace(/^tes /, 'mes ')
    : sessionName.replace(/^your /, 'my ');
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
