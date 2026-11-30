import { describe, expect, it } from 'vitest';
import {
  coachEndurancePrescriptionSchema,
  normalizeCoachEndurancePrescription,
} from '@sharpit/app/lib/planned-session/endurance/coach-endurance-prescription';
import {
  THRESHOLD_TESTS,
  bestWindowMean,
  cssFromTest,
  ftpFromTest,
  isThresholdTestId,
  runThresholdFromTest,
  testForSport,
  thresholdTestsDue,
  type SportThresholdState,
} from './threshold-tests';

const NOW = new Date('2026-11-30T10:00:00.000Z');

describe('the protocols', () => {
  it.each(Object.values(THRESHOLD_TESTS))('$id is a valid structured session', (test) => {
    expect(coachEndurancePrescriptionSchema.safeParse(test.prescription).success).toBe(true);
  });

  // A target band on the measured effort caps it (seen 2026-11-30: 162–171 W on a 20-minute FTP test).
  it.each(Object.values(THRESHOLD_TESTS))('$id sets no target on what it measures', (test) => {
    const stored = normalizeCoachEndurancePrescription({
      prescription: test.prescription,
      type: test.sport,
      intensity: null,
    });
    const measured = stored?.blocks
      .flatMap((block) => (block.kind === 'step' ? [block.step] : block.steps))
      .filter(
        (step) => step.notes?.includes('Note ton temps') || step.notes?.startsWith('Le test'),
      );
    expect(measured?.length).toBeGreaterThan(0);
    for (const step of measured ?? []) {
      expect(step.target).toEqual({ metric: 'none' });
    }
  });

  it('has one per sport and knows its ids', () => {
    expect(testForSport('BIKE').id).toBe('bike-ftp-20');
    expect(testForSport('RUN').id).toBe('run-threshold-30');
    expect(testForSport('SWIM').id).toBe('swim-css');
    expect(isThresholdTestId('swim-css')).toBe(true);
    expect(isThresholdTestId('ramp')).toBe(false);
  });
});

describe('results', () => {
  it('takes the best window, not the first', () => {
    expect(bestWindowMean([1, 1, 5, 5, 1], 2)).toBe(5);
    expect(bestWindowMean([1, 2], 3)).toBeNull();
  });

  it('reads FTP as 95 % of the best 20 minutes', () => {
    const ride = [...Array(600).fill(150), ...Array(1200).fill(260), ...Array(600).fill(120)];
    expect(ftpFromTest(ride)).toBe(247);
    expect(ftpFromTest(Array(600).fill(260))).toBeNull();
  });

  it('reads the run threshold from the fastest 30 minutes and their last 20 of heart rate', () => {
    // 15 min easy at 3 m/s, then 30 min at 4 m/s (4:10 /km), then easy again.
    const speeds = [...Array(900).fill(3), ...Array(1800).fill(4), ...Array(600).fill(3)];
    const distance = speeds.reduce<number[]>(
      (acc, speed) => [...acc, (acc.at(-1) ?? 0) + speed],
      [0],
    );
    const heartRate = [
      ...Array(900).fill(130),
      ...Array(600).fill(160),
      ...Array(1200).fill(172),
      ...Array(601).fill(125),
    ];
    expect(runThresholdFromTest(distance, heartRate)).toEqual({ paceSecPerKm: 250, lthr: 172 });
  });

  it('gives the pace alone without heart rate, and nothing for a short run', () => {
    const distance = Array.from({ length: 1900 }, (_, i) => i * 4);
    expect(runThresholdFromTest(distance, [])).toEqual({ paceSecPerKm: 250, lthr: null });
    expect(runThresholdFromTest(distance.slice(0, 600), [])).toBeNull();
  });

  it('reads CSS from the two times', () => {
    expect(cssFromTest(360, 168)).toBe(96);
    expect(cssFromTest(168, 360)).toBeNull();
    expect(cssFromTest(200, 150)).toBeNull();
  });
});

describe('thresholdTestsDue', () => {
  const state = (overrides: Partial<SportThresholdState>): SportThresholdState => ({
    sport: 'BIKE',
    practiced: true,
    hasValue: true,
    source: 'estimated',
    lastTestAt: null,
    scheduled: false,
    ...overrides,
  });

  it('owes a test for a missing or estimated threshold', () => {
    expect(
      thresholdTestsDue([state({}), state({ sport: 'RUN', hasValue: false, source: null })], NOW),
    ).toEqual(['BIKE', 'RUN']);
  });

  it('trusts what the athlete typed or the watch measured', () => {
    expect(
      thresholdTestsDue([state({ source: 'manual' }), state({ source: 'garmin' })], NOW),
    ).toEqual([]);
  });

  it('asks again twelve weeks after a test', () => {
    const recent = state({ source: 'test', lastTestAt: '2026-10-01T00:00:00.000Z' });
    const old = state({ sport: 'SWIM', source: 'test', lastTestAt: '2026-08-01T00:00:00.000Z' });
    expect(thresholdTestsDue([recent, old], NOW)).toEqual(['SWIM']);
  });

  it('owes nothing for a sport not practised or a test already planned', () => {
    expect(
      thresholdTestsDue(
        [state({ practiced: false }), state({ sport: 'RUN', scheduled: true })],
        NOW,
      ),
    ).toEqual([]);
  });
});
