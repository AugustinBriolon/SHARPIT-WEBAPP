/**
 * When to ask the athlete for news about a pain or injury.
 *
 * The follow-up used to exist only when the coach model happened to ask for it
 * inside a session analysis: no analysis, no linked activity, no credits — no
 * question, ever, and nothing ever came back to it. This rule is deterministic
 * and owns the loop; the model may still phrase the question, it no longer
 * decides whether one is asked.
 *
 * Pure: no I/O, no React.
 */

export type ReassessmentTrigger = 'after_session' | 'silence';

export type ReassessmentNote = {
  id: string;
  title: string;
  category: string;
  status: string;
  severity: number | null;
  resolvedAt: Date | string | null;
  /** When it was declared: the start of the silence for a zone never followed up. */
  startDate?: Date | string | null;
  /** A reading's severity, when the caller has it: it tells how long the zone has been quiet. */
  checkins: readonly { createdAt: Date | string; severity?: number | null }[];
};

export type ReassessmentDue = {
  noteId: string;
  noteTitle: string;
  trigger: ReassessmentTrigger;
  /** Null when the condition has never been followed up since it was declared. */
  daysSinceLastObservation: number | null;
  suggestedSeverity: number | null;
  /** A posture or mobility zone: asked how free it moves, not how much it hurts. */
  corrective?: boolean;
};

/** Only what actually constrains training is worth interrupting the athlete for. */
const FOLLOWED_CATEGORIES = new Set(['PAIN', 'INJURY']);
const FOLLOWED_STATUSES = new Set(['ACTIVE', 'MONITORING']);
/** Posture and mobility change slowly: asked about once a month, never after a session (ADR-178). */
const CORRECTIVE_CATEGORIES = new Set(['POSTURE', 'MOBILITY']);
export const CORRECTIVE_SILENCE_DAYS = { working: 30, maintained: 60 } as const;

export function isCorrectiveCondition(note: Pick<ReassessmentNote, 'category'>): boolean {
  return CORRECTIVE_CATEGORIES.has(note.category);
}

function correctiveDue(note: ReassessmentNote, now: Date): ReassessmentDue | null {
  if (note.resolvedAt !== null || !FOLLOWED_STATUSES.has(note.status)) {
    return null;
  }
  const last = lastObservationTime(note) ?? (note.startDate ? toTime(note.startDate) : null);
  if (last === null) {
    return null;
  }
  const quiet =
    note.status === 'MONITORING' || (note.severity !== null && note.severity <= QUIET_SEVERITY);
  const days = daysBetween(last, now.getTime());
  const threshold = quiet ? CORRECTIVE_SILENCE_DAYS.maintained : CORRECTIVE_SILENCE_DAYS.working;
  return days >= threshold
    ? {
        noteId: note.id,
        noteTitle: note.title,
        trigger: 'silence',
        daysSinceLastObservation: days,
        suggestedSeverity: note.severity,
        corrective: true,
      }
    : null;
}

/**
 * How long silence is acceptable. A painful condition earns a question sooner:
 * that is where the athlete's own reading changes fastest.
 */
export const SILENCE_DAYS = { high: 3, moderate: 5, low: 7, settled: 14, watched: 14 } as const;
/** Quiet this long, with no reading above it, a zone is settled: asked every two weeks (ADR-180). */
export const SETTLED_DAYS = 28;
/** Up to this, a zone is quiet: asked about now and then, no longer after every session. */
export const QUIET_SEVERITY = 2;

/**
 * A zone under watch, or one the athlete keeps answering « légère », is asked about at a
 * slower beat (ADR-171): the same question after every session, for a zone that no longer
 * changes, taught the athlete to stop reading it. No study sets how often to ask; the beat
 * follows the pain-monitoring practice of a weekly look, then every two weeks once the zone has
 * been quiet four weeks (ADR-180). `quietDays`: how long since a reading above 2/10.
 */
export function silenceThresholdDays(
  severity: number | null,
  status = 'ACTIVE',
  quietDays: number | null = null,
): number {
  if (status === 'MONITORING') {
    return SILENCE_DAYS.watched;
  }
  if (severity === null) {
    return SILENCE_DAYS.moderate;
  }
  if (severity >= 6) {
    return SILENCE_DAYS.high;
  }
  if (severity >= 3) {
    return SILENCE_DAYS.moderate;
  }
  return quietDays !== null && quietDays >= SETTLED_DAYS ? SILENCE_DAYS.settled : SILENCE_DAYS.low;
}

/** Days since the last reading above quiet, or since the declaration when there was none. */
function quietDays(note: ReassessmentNote, nowMs: number): number | null {
  const loud = note.checkins
    .filter((checkin) => (checkin.severity ?? 0) > QUIET_SEVERITY)
    .map((checkin) => toTime(checkin.createdAt));
  const since =
    loud.length > 0 ? Math.max(...loud) : note.startDate ? toTime(note.startDate) : null;
  return since === null ? null : daysBetween(since, nowMs);
}

function toTime(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function lastObservationTime(note: ReassessmentNote): number | null {
  const times = note.checkins.map((checkin) => toTime(checkin.createdAt));
  return times.length > 0 ? Math.max(...times) : null;
}

export function isFollowedCondition(note: ReassessmentNote): boolean {
  if (note.resolvedAt !== null) {
    return false;
  }
  return FOLLOWED_CATEGORIES.has(note.category) && FOLLOWED_STATUSES.has(note.status);
}

function daysBetween(fromMs: number, toMs: number): number {
  return Math.floor((toMs - fromMs) / 86_400_000);
}

/**
 * A session the athlete actually did is the moment their body answered the
 * question for them — ask while it is still fresh.
 */
function answeredSince(note: ReassessmentNote, sinceMs: number): boolean {
  return note.checkins.some((checkin) => toTime(checkin.createdAt) >= sinceMs);
}

function afterSessionDue(
  note: ReassessmentNote,
  lastRealisedSessionAt: Date | string | null,
  now: Date,
): boolean {
  if (!lastRealisedSessionAt) {
    return false;
  }
  // A quiet zone and one under watch wait for their slower beat instead.
  const quiet = note.severity !== null && note.severity <= QUIET_SEVERITY;
  if (quiet || note.status === 'MONITORING') {
    return false;
  }
  const sessionMs = toTime(lastRealisedSessionAt);
  return sessionMs <= now.getTime() && !answeredSince(note, sessionMs);
}

export function reassessmentDue(input: {
  note: ReassessmentNote;
  /** Most recent realised session that could have loaded the condition. */
  lastRealisedSessionAt: Date | string | null;
  now: Date;
}): ReassessmentDue | null {
  const { note, now } = input;
  if (isCorrectiveCondition(note)) {
    return correctiveDue(note, now);
  }
  if (!isFollowedCondition(note)) {
    return null;
  }

  const lastObservation = lastObservationTime(note);
  const daysSinceLastObservation =
    lastObservation === null ? null : daysBetween(lastObservation, now.getTime());
  const base = {
    noteId: note.id,
    noteTitle: note.title,
    daysSinceLastObservation,
    suggestedSeverity: note.severity,
  };

  if (afterSessionDue(note, input.lastRealisedSessionAt, now)) {
    return { ...base, trigger: 'after_session' };
  }

  const silentEnough =
    daysSinceLastObservation !== null &&
    daysSinceLastObservation >=
      silenceThresholdDays(note.severity, note.status, quietDays(note, now.getTime()));

  return silentEnough ? { ...base, trigger: 'silence' } : null;
}

/** Every condition currently owed a check-in, worst first. */
export function dueReassessments(input: {
  notes: readonly ReassessmentNote[];
  lastRealisedSessionAt: Date | string | null;
  now: Date;
}): ReassessmentDue[] {
  return input.notes
    .map((note) =>
      reassessmentDue({
        note,
        lastRealisedSessionAt: input.lastRealisedSessionAt,
        now: input.now,
      }),
    )
    .filter((due): due is ReassessmentDue => due !== null)
    .sort((a, b) => (b.suggestedSeverity ?? 0) - (a.suggestedSeverity ?? 0));
}

/** The question the athlete reads — says why it is being asked now. */
export function reassessmentQuestion(due: ReassessmentDue): string {
  if (due.corrective) {
    return `Où en est « ${due.noteTitle} » ? Plus libre, pareil ou plus raide qu’il y a un mois ?`;
  }
  if (due.trigger === 'after_session') {
    return `Comment va « ${due.noteTitle} » après cette séance ?`;
  }
  const days = due.daysSinceLastObservation;
  if (days === null) {
    return `Où en est « ${due.noteTitle} » ?`;
  }
  return `Pas de nouvelles de « ${due.noteTitle} » depuis ${days} jours. Où en est-ce ?`;
}
