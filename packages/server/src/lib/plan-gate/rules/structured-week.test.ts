import { describe, expect, it } from 'vitest';
import { structuredWeekRule } from './structured-week';
import { baseContext, baseProposal } from '../test-fixtures';

/** The athlete's own week (2026-11-29): 07:30–20:00, Mondays long, Tuesdays short, weekends run. */
const declaredWeek = {
  version: 1 as const,
  targetSessionsPerWeek: null,
  availableWeekdays: [],
  earliestStart: '07:30',
  latestEnd: '20:00',
  days: {
    '1': { length: 'long' as const, slots: [{ start: '12:00', end: '14:00' }] },
    '2': { length: 'short' as const },
    '6': { sports: ['RUN' as const] },
  },
  minHoursBetweenSessions: 4,
  minGymStrengthPerWeek: 1,
};
const WEEK = {
  planWindow: { start: new Date('2026-07-13T00:00:00'), days: 7 },
  declaredWeek,
} as const;
const codes = (findings: { ruleCode: string }[]) => findings.map((finding) => finding.ruleCode);

describe('structuredWeekRule', () => {
  it('is silent when no structured week was declared', () => {
    expect(structuredWeekRule(baseContext({}), [baseProposal({ startTime: '05:00' })])).toEqual([]);
  });

  it('is silent on a week that keeps every rule', () => {
    const findings = structuredWeekRule(baseContext(WEEK), [
      baseProposal({ date: '2026-07-13', startTime: '12:00', durationMin: 90, type: 'BIKE' }),
      baseProposal({ date: '2026-07-14', startTime: '18:30', durationMin: 45, type: 'STRENGTH' }),
      baseProposal({ date: '2026-07-18', startTime: '09:00', durationMin: 70, type: 'RUN' }),
    ]);
    expect(findings).toEqual([]);
  });

  it('warns on a session outside the hours, a long one on a short day, the wrong sport', () => {
    const findings = structuredWeekRule(baseContext(WEEK), [
      baseProposal({ date: '2026-07-13', startTime: '06:30', durationMin: 45, type: 'RUN' }),
      baseProposal({ date: '2026-07-14', startTime: '19:00', durationMin: 90, type: 'RUN' }),
      baseProposal({ date: '2026-07-18', startTime: '10:00', durationMin: 60, type: 'SWIM' }),
      baseProposal({ date: '2026-07-16', startTime: '18:00', durationMin: 40, type: 'STRENGTH' }),
    ]);
    expect(codes(findings)).toEqual(
      expect.arrayContaining([
        'AVAILABILITY_HOURS',
        'AVAILABILITY_LONG_ON_SHORT_DAY',
        'AVAILABILITY_SPORT_DAY',
      ]),
    );
    expect(findings.every((finding) => finding.severity === 'WARNING')).toBe(true);
  });

  it('warns on two sessions of a day closer than the gap, and on a week without strength', () => {
    const findings = structuredWeekRule(baseContext(WEEK), [
      baseProposal({ date: '2026-07-13', startTime: '12:00', durationMin: 60, type: 'BIKE' }),
      baseProposal({ date: '2026-07-13', startTime: '15:00', durationMin: 30, type: 'RUN' }),
    ]);
    expect(codes(findings)).toEqual(
      expect.arrayContaining(['AVAILABILITY_GAP', 'AVAILABILITY_STRENGTH']),
    );
  });
});
