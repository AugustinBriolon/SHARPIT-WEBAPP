/**
 * What changed a planned session, for a client to explain it: the morning recalibration the
 * athlete accepted, read from the decision that proposed it. The session itself is overwritten
 * in place; the decision froze the before and the after when it was proposed.
 */

import type {
  BodySignal,
  MorningChangeRow,
  SessionShapes,
} from '@sharpit/app/lib/decision-memory/types';

export type PlannedSessionChange = {
  readonly kind: 'MORNING_RECALIBRATION';
  /** When the athlete accepted it (ISO). */
  readonly at: string;
  readonly direction: 'DOWN' | 'UP';
  /** « Endurance 45 min → Tempo 40 min », as the proposal worded it. */
  readonly summary: string;
  /** Why the coach proposed it. */
  readonly why: string;
  readonly from: PlannedSessionChangeSide;
  readonly to: PlannedSessionChangeSide;
  /** The session before and after, figure by figure; empty on a change made before ADR-200. */
  readonly changes: readonly MorningChangeRow[];
  /** What the body said that morning, against the athlete's own range. */
  readonly evidence: readonly BodySignal[];
  /** Step by step, before and after; absent for strength and on an older change. */
  readonly shapes?: SessionShapes;
};

export type PlannedSessionChangeSide = {
  readonly intensity: string | null;
  readonly durationMin: number | null;
  readonly load: number | null;
  readonly description: string | null;
};

type MorningRecalibrationSnapshot = {
  direction?: unknown;
  changeSummary?: unknown;
  why?: unknown;
  fromIntensity?: unknown;
  toIntensity?: unknown;
  fromDurationMin?: unknown;
  toDurationMin?: unknown;
  fromLoad?: unknown;
  toLoad?: unknown;
  fromDescription?: unknown;
  toDescription?: unknown;
  changes?: readonly MorningChangeRow[];
  evidence?: readonly BodySignal[];
  shapes?: SessionShapes;
};

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;
const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The change an accepted action carries, or null when its decision was no recalibration. */
export function changeFromAcceptedAction(action: {
  occurredAt: Date;
  snapshotContext: unknown;
}): PlannedSessionChange | null {
  const context = action.snapshotContext as {
    morningRecalibration?: MorningRecalibrationSnapshot;
  } | null;
  const mr = context?.morningRecalibration;
  if (!mr || (mr.direction !== 'DOWN' && mr.direction !== 'UP')) {
    return null;
  }
  const summary = text(mr.changeSummary);
  if (!summary) {
    return null;
  }
  return {
    kind: 'MORNING_RECALIBRATION',
    at: action.occurredAt.toISOString(),
    direction: mr.direction,
    summary,
    why: text(mr.why) ?? '',
    from: {
      intensity: text(mr.fromIntensity),
      durationMin: number(mr.fromDurationMin),
      load: number(mr.fromLoad),
      description: text(mr.fromDescription),
    },
    to: {
      intensity: text(mr.toIntensity),
      durationMin: number(mr.toDurationMin),
      load: number(mr.toLoad),
      description: text(mr.toDescription),
    },
    changes: mr.changes ?? [],
    evidence: mr.evidence ?? [],
    shapes: mr.shapes,
  };
}

/** The newest change per session, from accepted actions sorted newest first. */
export function mapChangesFromActions(
  actions: ReadonlyArray<{
    resultingPlannedSessionId: string | null;
    occurredAt: Date;
    snapshotContext: unknown;
  }>,
): Map<string, PlannedSessionChange> {
  const result = new Map<string, PlannedSessionChange>();
  for (const action of actions) {
    const id = action.resultingPlannedSessionId;
    if (!id || result.has(id)) {
      continue;
    }
    const change = changeFromAcceptedAction(action);
    if (change) {
      result.set(id, change);
    }
  }
  return result;
}
