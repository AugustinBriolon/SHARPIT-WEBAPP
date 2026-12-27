import type { AthleteLocale } from '@sharpit/shared/locale';
import type { AdaptPlan } from '@sharpit/app/lib/validators/coach';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { evaluateForConstruction } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { buildWeek, type EngineSession, type WeekEngineInput } from './week-engine';

/**
 * « Ajuster le planning » by rules (ADR-210): the engine writes the week it would write today,
 * from the athlete as they are now, and the adjustment is the difference with the plan in place.
 * A session the engine would write the same is left alone, so a plan that still fits changes
 * nothing.
 */

type Change = AdaptPlan['changes'][number];

/** A session still to do in the window, as the plan holds it. */
export type PlannedForAdjustment = {
  id: string;
  /** yyyy-MM-dd */
  date: string;
  type: string;
  intensity: string | null;
  durationMin: number | null;
  /** A brick's leg: the chain is the coach's and is not rewritten piece by piece. */
  brick: boolean;
};

/** The engine reads a window as one week: beyond seven days the plan is left as it stands. */
export const ADJUSTMENT_DAYS = 7;
/** A length this close to the engine's is the same session. */
const SAME_LENGTH = 0.25;

const COPY = {
  fr: {
    none: 'Ton plan tient toujours : recalculée sur ton état du jour, la semaine reste la même.',
    summary: (changes: number) =>
      changes === 1
        ? 'Semaine recalculée sur ton état du jour : 1 changement.'
        : `Semaine recalculée sur ton état du jour : ${changes} changements.`,
    removed: 'Recalculée sur ton état du jour, la semaine ne garde pas cette séance.',
    moved: (why: string) => `Déplacée sur un jour qui lui convient mieux. ${why}`,
  },
  en: {
    none: 'Your plan still holds: rebuilt from how you are today, the week stays the same.',
    summary: (changes: number) =>
      changes === 1
        ? 'Week rebuilt from how you are today: 1 change.'
        : `Week rebuilt from how you are today: ${changes} changes.`,
    removed: 'Rebuilt from how you are today, the week does not keep this session.',
    moved: (why: string) => `Moved to a day that suits it better. ${why}`,
  },
} satisfies Record<AthleteLocale, unknown>;

const isHard = (intensity: string | null) =>
  intensity !== null && PLAN_GATE_HIGH_INTENSITY.has(intensity);

function dayKeyAt(start: Date, offset: number): string {
  const day = new Date(start);
  day.setDate(day.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** The same session, near enough that rewriting it would only be noise. */
function sameSession(planned: PlannedForAdjustment, built: EngineSession): boolean {
  if (
    planned.intensity !== built.intensity &&
    isHard(planned.intensity) !== isHard(built.intensity)
  ) {
    return false;
  }
  if (isHard(built.intensity) && planned.intensity !== built.intensity) {
    return false;
  }
  if (planned.durationMin === null) {
    return false;
  }
  return Math.abs(planned.durationMin - built.durationMin) <= built.durationMin * SAME_LENGTH;
}

function written(built: EngineSession, date: string | null, reason: string) {
  return {
    date,
    type: built.type,
    intensity: built.intensity,
    title: built.title,
    description: null,
    strengthPrescription: built.strengthPrescription ?? null,
    endurancePrescription: built.endurancePrescription ?? null,
    durationMin: built.durationMin,
    load: Math.round(built.load),
    reason,
  };
}

/**
 * The engine's input with the sessions still to do taken out of the Gate's reading, so the week
 * is written as if they were not there. Done sessions and bricks stay: they are not rewritten.
 */
export function inputWithoutPending(
  input: WeekEngineInput,
  pending: readonly PlannedForAdjustment[],
): WeekEngineInput {
  const rewritten = new Set(pending.filter((session) => !session.brick).map((s) => s.id));
  return {
    ...input,
    gate: {
      ...input.gate,
      existingSessions: input.gate.existingSessions.filter((s) => !rewritten.has(s.id)),
    },
  };
}

function proposalAt(session: EngineSession, date: string): GateProposal {
  return {
    sessionId: null,
    action: 'ADD',
    date,
    startTime: null,
    type: session.type,
    intensity: session.intensity,
    durationMin: session.durationMin,
    load: session.load,
    title: session.title,
    strengthPrescription: session.strengthPrescription ?? null,
    endurancePrescription: session.endurancePrescription ?? null,
    rationale: session.rationale,
  };
}

/**
 * An easy or strength session the engine only puts on another day stays where the athlete has it,
 * if its day is still free of the engine's other sessions and the Gate still takes it there: a
 * week rebuilt from another start shuffles days, and a coach does not move a session for nothing.
 */
function staysPut(
  input: WeekEngineInput,
  session: PlannedForAdjustment,
  twin: { session: EngineSession; date: string },
  others: readonly { session: EngineSession; date: string }[],
): boolean {
  if (isHard(session.intensity) || isHard(twin.session.intensity)) {
    return false;
  }
  if (!sameSession(session, twin.session) || others.some((o) => o.date === session.date)) {
    return false;
  }
  const result = evaluateForConstruction(
    { ...input.gate, planWindow: { start: input.start, days: input.days } },
    [...others.map((o) => proposalAt(o.session, o.date)), proposalAt(twin.session, session.date)],
  );
  return (
    result.sessions.every((s) => s.status !== 'REJECTED') &&
    !result.planLevelFindings.some((f) => f.ruleCode === 'WEEKLY_LOAD_EXCEEDED')
  );
}

/** The changes that turn the plan in place into the week the engine writes today. */
export function adjustWeek(
  input: WeekEngineInput,
  planned: readonly PlannedForAdjustment[],
): Pick<AdaptPlan, 'summary' | 'changes'> {
  const copy = COPY[input.locale] ?? COPY.fr;
  const pendingInput = inputWithoutPending(input, planned);
  const week = buildWeek({
    ...pendingInput,
    inPlace: planned.filter((session) => !session.brick),
  });
  // A brick the engine writes is two linked legs: the adjustment cannot link them, so it adds none.
  const built = week.sessions
    .filter((session) => !session.brick)
    .map((session) => ({ session, date: dayKeyAt(input.start, session.dayOffset) }));
  const pending = planned.filter((session) => !session.brick);
  const changes: Change[] = [];
  const leftBuilt = new Set(built);
  const leftPlanned = new Set(pending);

  // Same day, same sport: the session stays where it is, rewritten only if it differs.
  for (const session of pending) {
    const twin = [...leftBuilt].find(
      (b) => b.date === session.date && b.session.type === session.type,
    );
    if (!twin) {
      continue;
    }
    leftBuilt.delete(twin);
    leftPlanned.delete(session);
    if (!sameSession(session, twin.session)) {
      changes.push({
        action: 'MODIFY',
        sessionId: session.id,
        ...written(twin.session, null, twin.session.rationale),
      });
    }
  }
  // Same sport, another day: a move, rather than a removal and an addition.
  for (const session of [...leftPlanned]) {
    const twin = [...leftBuilt].find((b) => b.session.type === session.type);
    if (!twin) {
      continue;
    }
    leftBuilt.delete(twin);
    leftPlanned.delete(session);
    const others = built.filter((b) => b !== twin);
    if (staysPut(pendingInput, session, twin, others)) {
      continue;
    }
    changes.push({
      action: 'MODIFY',
      sessionId: session.id,
      ...written(twin.session, twin.date, copy.moved(twin.session.rationale)),
    });
  }
  for (const session of leftPlanned) {
    changes.push({
      action: 'REMOVE',
      sessionId: session.id,
      date: null,
      type: null,
      intensity: null,
      title: null,
      description: null,
      durationMin: null,
      load: null,
      reason: copy.removed,
    });
  }
  for (const { session, date } of leftBuilt) {
    changes.push({ action: 'ADD', sessionId: null, ...written(session, date, session.rationale) });
  }
  return {
    summary: changes.length === 0 ? copy.none : copy.summary(changes.length),
    changes,
  };
}
