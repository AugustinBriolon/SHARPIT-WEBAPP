import type { ConditionObservationInput } from '@sharpit/core/inference/physical-health/types';
import type { FunctionalImpact } from '@sharpit/core/physical-health/types';

/** The athlete's declaration as it stands: what the zone form last said. */
export type ZoneDeclaration = {
  noteId: string;
  severity: number | null;
  functionalImpact: string | null;
  updatedAt: Date;
};

/** A check-in rewrites its note within the same request: closer than this, it is that reading. */
const SAME_WRITE_MS = 60_000;

/**
 * The declaration counted as the latest reading when the athlete said it after their last
 * check-in (ADR-213). The inference reads readings only: a zone declared at 5/10 and never
 * checked in on read 0, and every reader of the snapshot heard 0.
 */
export function withDeclaredReading(
  observations: readonly ConditionObservationInput[],
  declaration: ZoneDeclaration | null | undefined,
  referenceAt: Date,
): ConditionObservationInput[] {
  if (!declaration || declaration.severity === null) {
    return [...observations];
  }
  const declaredAt = declaration.updatedAt.getTime();
  if (declaredAt > referenceAt.getTime()) {
    return [...observations];
  }
  const lastReadingAt = Math.max(0, ...observations.map((o) => o.observedAt.getTime()));
  if (declaredAt <= lastReadingAt + SAME_WRITE_MS) {
    return [...observations];
  }
  return [
    ...observations,
    {
      id: `declared:${declaration.noteId}`,
      observedAt: declaration.updatedAt,
      symptomPresent: declaration.severity > 0,
      severityReported: declaration.severity,
      functionalImpact: (declaration.functionalImpact as FunctionalImpact | null) ?? null,
      context: 'MANUAL',
    },
  ];
}
