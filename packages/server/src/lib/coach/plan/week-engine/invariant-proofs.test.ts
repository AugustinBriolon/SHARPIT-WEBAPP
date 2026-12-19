import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { addDays, format, startOfWeek } from 'date-fns';
import { describe, expect, it, vi } from 'vitest';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import { toUtcDateOnly } from '@sharpit/app/lib/travel-context/calendar-date';
import { trainingLoadAt, weekKeyOf } from '@sharpit/server/lib/plan-gate/week-key';
import { decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';

/**
 * Proofs for the invariants a property test can only sample (ADR-203): each domain here is
 * finite and enumerated whole, or the proof is structural and these tests hold its premises —
 * a change that breaks a premise breaks the build, not the proof's conclusion silently.
 */

vi.mock('@sharpit/server/lib/athlete-state/snapshot-service', () => ({
  getOrBuildAthleteSnapshot: vi.fn(),
}));
vi.mock('@sharpit/server/infrastructure/athlete-state/snapshot-repository', () => ({
  getLatestAthleteSnapshot: vi.fn(),
}));

const here = path.dirname(new URL(import.meta.url).pathname);
const read = (file: string) => readFileSync(path.join(here, file), 'utf8');

describe('restedSnapshot, over its whole domain', () => {
  const TIERS = [null, 'HIGH', 'MEDIUM', 'LOW', 'INSUFFICIENT'] as const;

  it('reads yesterday exactly when today is low and yesterday is not (25 of 25 cases)', async () => {
    const { getLatestAthleteSnapshot } =
      await import('@sharpit/server/infrastructure/athlete-state/snapshot-repository');
    const { restedSnapshot } = await import('@sharpit/server/lib/plan-gate/build-context');
    for (const today of TIERS) {
      for (const yesterday of TIERS) {
        vi.mocked(getLatestAthleteSnapshot).mockImplementation(async ({ trainingDayId: day }) => {
          const tier = day === '2026-12-19' ? today : yesterday;
          return {
            snapshotId: day,
            decision: tier ? decisionState({ confidenceTier: tier } as never) : null,
          } as never;
        });
        const read = (await restedSnapshot('a', '2026-12-19')).snapshotId;
        const expected = today === 'LOW' && yesterday !== null && yesterday !== 'LOW';
        expect(read).toBe(expected ? '2026-12-18' : '2026-12-19');
      }
    }
  });
});

describe('weekKeyOf, every day from 1970 to 2100', () => {
  it('is the local Monday date-fns defines', () => {
    const first = new Date(1970, 0, 1, 12);
    for (let i = 0; i < 131 * 366; i += 1) {
      const date = addDays(first, i);
      expect(weekKeyOf(date)).toBe(format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd'));
    }
  });
});

/** The overlap as written before ADR-203, kept as the reference. */
function referenceOverlap(
  a: { startDate: Date | string; endDate: Date | string },
  b: { startDate: Date | string; endDate: Date | string },
): boolean {
  const day = (value: Date | string) =>
    toUtcDateOnly(typeof value === 'string' ? new Date(value) : value);
  return (
    day(a.startDate).getTime() <= day(b.endDate).getTime() &&
    day(a.endDate).getTime() >= day(b.startDate).getTime()
  );
}

describe('travelRangesOverlap, against the reference', () => {
  /**
   * Proof: Date.UTC(y, m, d) of an instant's own UTC day is t − (t mod 86 400 000), i.e.
   * floor(t / 86 400 000) · 86 400 000 (UTC has no leap seconds in ECMAScript time), so comparing
   * the floored day numbers orders exactly as comparing the floored Dates; NaN compares false in
   * both. The cases below sample the boundaries the proof turns on.
   */
  it('agrees on day boundaries, both sides of 1970, strings, Dates and invalid values', () => {
    const instants = [
      '2026-12-19',
      '2026-12-19T00:00:00.000Z',
      '2026-12-19T23:59:59.999Z',
      '2026-12-20T00:00:00.000Z',
      '1969-12-31T23:59:59.999Z',
      '1970-01-01T00:00:00.000Z',
      '2026-12-19T00:00:00+01:00',
      'not a date',
    ];
    const values = [...instants, ...instants.map((value) => new Date(value))];
    for (const aStart of values) {
      for (const aEnd of values) {
        for (const bStart of values.slice(0, 8)) {
          for (const bEnd of values.slice(8)) {
            const a = { startDate: aStart, endDate: aEnd };
            const b = { startDate: bStart, endDate: bEnd };
            expect(travelRangesOverlap(a, b)).toBe(referenceOverlap(a, b));
          }
        }
      }
    }
  });
});

describe('the premises of the structural proofs', () => {
  const gate = path.join(here, '../../../plan-gate');
  const rule = (name: string) => readFileSync(path.join(gate, 'rules', `${name}.ts`), 'utf8');

  /**
   * ADR-201 « no session the Gate rejects »: the engine drops whatever its last evaluation rejects.
   * That holds for the week it returns if (1) no rule judging the whole week can reject, so
   * taking sessions away cannot reject one that stays, and (2) what the engine sets after that
   * evaluation — start times, the recovery label — is read by no rejecting rule.
   */
  it('no whole-week rule can reject', () => {
    for (const name of [
      'weekly-load',
      'availability-match',
      'structured-week',
      'intensity-distribution',
      'zone-progression',
      'strength-frequency',
    ]) {
      expect(rule(name)).not.toContain("severity: 'REJECTED'");
    }
  });

  it('no rejecting rule reads a start time or a reason', () => {
    for (const name of [
      'activity-status',
      'completed-conflict',
      'decision-compatibility',
      'declared-window',
      'malformed-and-duplicate',
      'medical-clearance',
      'physical-health',
      'practiced-sports',
    ]) {
      const source = rule(name);
      expect(source).not.toMatch(/proposal\.startTime|proposal\.rationale/);
    }
  });

  /**
   * ADR-204: the engine builds with `evaluateForConstruction`, the rejecting rules only. It decides
   * as `evaluatePlan` would if no other rule can reject or offer a safer alternative.
   */
  it('only the rejecting rules can reject a session or offer its alternative', () => {
    const files = readdirSync(path.join(gate, 'rules')).filter(
      (file) => file.endsWith('.ts') && !file.endsWith('.test.ts'),
    );
    const rejecting = new Set([
      'activity-status',
      'completed-conflict',
      'decision-compatibility',
      'declared-window',
      'malformed-and-duplicate',
      'medical-clearance',
      'physical-health',
      'practiced-sports',
    ]);
    for (const file of files) {
      const name = file.replace(/\.ts$/, '');
      const source = rule(name);
      if (!rejecting.has(name)) {
        expect(source, name).not.toContain("severity: 'REJECTED'");
        expect(source, name).not.toContain('saferAlternative:');
      }
    }
    expect(readFileSync(path.join(gate, 'evaluate-plan.ts'), 'utf8')).toMatch(
      /REJECTING_RULES[^=]*= \[\s*malformedAndDuplicateRule,\s*completedConflictRule,\s*practicedSportsRule,\s*declaredWindowRule,\s*activityStatusRule,\s*decisionCompatibilityRule,\s*physicalHealthRule,\s*medicalClearanceRule,\s*\]/,
    );
  });

  /** Determinism: the engine is a function of its input when it reads no clock and no dice. */
  it('the engine reads no clock and no randomness', () => {
    for (const file of [
      'week-engine.ts',
      'week-preferences.ts',
      'session-library.ts',
      'week-engine-copy.ts',
    ]) {
      expect(read(file)).not.toMatch(/Date\.now\(|Math\.random\(|new Date\(\)/);
    }
  });
});

describe('trainingLoadAt', () => {
  /**
   * Its memo is keyed by the history array: correct while a history is never changed after it is
   * read. The Gate's type makes it readonly; this is the counterexample a cast would open.
   */
  it('serves a stale reading if a history is mutated after it is read (premise: readonly)', () => {
    const stress: { date: Date; load: number | null }[] = [
      { date: new Date(Date.UTC(2026, 5, 10, 12)), load: 50 },
    ];
    const ref = new Date(2026, 5, 12);
    const before = trainingLoadAt(stress, ref).weeklyLoad;
    stress.push({ date: new Date(Date.UTC(2026, 5, 11, 12)), load: 50 });
    expect(trainingLoadAt(stress, ref).weeklyLoad).toBe(before);
  });
});

describe('parisTrainingDayId, every hour from 1996 to 2099', () => {
  /**
   * Proof by enumeration: within a UTC hour the Paris date cannot change (both offsets are whole
   * hours), so agreeing on every hour boundary is agreeing on every instant. Transitions sit on
   * hour boundaries (01:00 UTC).
   */
  it('names the day computeTrainingDayId names', async () => {
    const { computeTrainingDayId } = await import('@sharpit/core/training/training-day');
    const { parisTrainingDayId } = await import('@sharpit/server/lib/training/load/training-load');
    const from = Date.UTC(1995, 11, 31, 0);
    const to = Date.UTC(2100, 0, 1, 23);
    let disagree = 0;
    for (let time = from; time <= to; time += 3_600_000) {
      const date = new Date(time);
      if (parisTrainingDayId(date) !== computeTrainingDayId(date)) {
        disagree += 1;
      }
    }
    expect(disagree).toBe(0);
  }, 120_000);
});
