import { describe, expect, it } from 'vitest';
import { inferConditionState } from '@sharpit/core/inference/physical-health/scoring';
import type {
  ConditionInferenceInput,
  ConditionObservationInput,
} from '@sharpit/core/inference/physical-health/types';
import { withDeclaredReading, type ZoneDeclaration } from './declared-reading';

const DAY = 86_400_000;
const REFERENCE = new Date('2026-12-19T23:59:59.999Z');

function reading(daysAgo: number, severity: number): ConditionObservationInput {
  return {
    id: `r-${daysAgo}-${severity}`,
    observedAt: new Date(REFERENCE.getTime() - daysAgo * DAY),
    symptomPresent: severity > 0,
    severityReported: severity,
    functionalImpact: null,
    context: 'MANUAL',
  };
}

function declaration(daysAgo: number, severity: number | null): ZoneDeclaration {
  return {
    noteId: 'note',
    severity,
    functionalImpact: null,
    updatedAt: new Date(REFERENCE.getTime() - daysAgo * DAY),
  };
}

function inferred(observations: readonly ConditionObservationInput[]): number {
  const condition: ConditionInferenceInput = {
    id: 'c',
    label: 'Zone',
    bodyRegion: 'Genou',
    side: 'NA',
    type: 'PAIN',
    affectsTraining: true,
    startedAt: new Date('2026-01-01'),
    resolvedAt: null,
    recurrenceCount: 0,
    observations,
    functionalCapacities: [],
    episodes: [],
  };
  return inferConditionState(condition, REFERENCE, REFERENCE).severity;
}

describe('withDeclaredReading', () => {
  it('reads a zone declared and never checked in at its declared level (prod: shoulders 5/10 read 0)', () => {
    expect(inferred([])).toBe(0);
    expect(inferred(withDeclaredReading([], declaration(93, 5), REFERENCE))).toBe(5);
  });

  it('adds nothing when the note was rewritten by its own check-in', () => {
    const last = reading(2, 3);
    const sameWrite = {
      ...declaration(2, 3),
      updatedAt: new Date(last.observedAt.getTime() + 200),
    };
    expect(withDeclaredReading([last], sameWrite, REFERENCE)).toEqual([last]);
  });

  it('takes an edit made after the last check-in as the latest word', () => {
    const observations = withDeclaredReading([reading(10, 1)], declaration(1, 6), REFERENCE);
    expect(observations).toHaveLength(2);
    expect(inferred(observations)).toBe(6);
  });

  it('ignores a declaration made after the day being read', () => {
    expect(withDeclaredReading([reading(3, 2)], declaration(-1, 8), REFERENCE)).toHaveLength(1);
  });

  it('ignores a declaration without a level', () => {
    expect(withDeclaredReading([reading(3, 2)], declaration(1, null), REFERENCE)).toHaveLength(1);
  });
});

/** Deterministic: the same histories on every run, so a failure names its seed. */
function generator(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state % (max + 1);
  };
}

type Case = { readings: ConditionObservationInput[]; declared: ZoneDeclaration };

function drawCase(next: (max: number) => number): Case {
  const count = next(8);
  const readings = Array.from({ length: count }, () => reading(next(120) + 1, next(10)));
  const lastDaysAgo = Math.min(
    121,
    ...readings.map((r) => (REFERENCE.getTime() - r.observedAt.getTime()) / DAY),
  );
  // The declaration comes after every reading: the athlete's newest word.
  return {
    readings,
    declared: declaration(Math.max(0, lastDaysAgo - 1 - next(30) / 31), next(10)),
  };
}

const CASES = Number(process.env.PROPERTY_ZONES ?? 10_000);

describe('declared zones read by the inference — properties', () => {
  const next = generator(213);
  const cases = Array.from({ length: CASES }, () => drawCase(next));

  it('never reads a declared pain lower than the athlete said it', () => {
    const under = cases.filter(
      ({ readings, declared }) =>
        inferred(withDeclaredReading(readings, declared, REFERENCE)) < (declared.severity ?? 0),
    );
    expect(under).toEqual([]);
  });

  it('never reads it higher than the athlete ever said in four weeks', () => {
    const over = cases.filter(({ readings, declared }) => {
      const recent = readings
        .filter((r) => REFERENCE.getTime() - r.observedAt.getTime() <= 28 * DAY)
        .map((r) => r.severityReported ?? 0);
      const ceiling = Math.max(declared.severity ?? 0, ...recent);
      return inferred(withDeclaredReading(readings, declared, REFERENCE)) > ceiling;
    });
    expect(over).toEqual([]);
  });

  it('reads the declaration exactly when nothing else was said in four weeks', () => {
    const off = cases.filter(({ readings, declared }) => {
      const recent = readings.some((r) => REFERENCE.getTime() - r.observedAt.getTime() <= 28 * DAY);
      return (
        !recent &&
        inferred(withDeclaredReading(readings, declared, REFERENCE)) !== declared.severity
      );
    });
    expect(off).toEqual([]);
  });

  it('measured: without the declaration the inference under-reads one case in N', () => {
    const under = cases.filter(
      ({ readings, declared }) => inferred(readings) < (declared.severity ?? 0) - 0.5,
    ).length;
    console.info(`[declared-reading] before: ${under}/${cases.length} under-read; after: 0`);
    expect(under).toBeGreaterThan(0);
  });
});
