import { describe, expect, it } from 'vitest';
import {
  BIOLOGICAL_AGE_METHOD,
  ageInYears,
  bloodTestWeight,
  confidenceBand,
  estimateBiologicalAge,
  fitnessAge,
  restingHrMedian,
  restingHrNorm,
  type BiologicalAgeInputs,
} from '@sharpit/server/lib/body/biological-age';
import { PHENOAGE_MARKERS } from '@sharpit/server/lib/body/phenoage';
import { FULL_BLOOD_TEST } from './blood-test.fixture';

const now = new Date('2026-09-27T12:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

function inputs(overrides: Partial<BiologicalAgeInputs> = {}): BiologicalAgeInputs {
  return {
    birthDate: new Date('1990-05-10T00:00:00.000Z'),
    sex: 'male',
    vo2maxRunning: 49,
    vo2maxCycling: null,
    vo2maxMeasuredAt: daysAgo(3),
    ...overrides,
  };
}

describe('fitnessAge', () => {
  it('lands on the decade midpoint when the reading equals its mean', () => {
    expect(fitnessAge(49, 'male')).toBe(35);
    expect(fitnessAge(38, 'female')).toBe(45);
  });

  it('interpolates between midpoints', () => {
    expect(fitnessAge(44.5, 'male')).toBe(50);
  });

  it('extends the end segments and clamps to 20–80', () => {
    expect(fitnessAge(56, 'male')).toBe(21);
    expect(fitnessAge(70, 'male')).toBe(20);
    expect(fitnessAge(15, 'female')).toBe(80);
  });
});

describe('ageInYears', () => {
  it('counts a birthday only once it has passed', () => {
    expect(ageInYears(new Date('1990-09-27T00:00:00.000Z'), now)).toBe(36);
    expect(ageInYears(new Date('1990-09-28T00:00:00.000Z'), now)).toBe(35);
  });
});

describe('estimateBiologicalAge', () => {
  it('estimates from running VO₂max with high confidence for a recent reading', () => {
    expect(estimateBiologicalAge(inputs(), now)).toEqual({
      years: 35,
      chronologicalYears: 36,
      method: BIOLOGICAL_AGE_METHOD,
      confidence: 0.9,
      confidenceBand: 'high',
      inputs: ['vo2maxRun', 'sex', 'birthDate'],
      contributions: [
        {
          key: 'vo2max',
          years: -1.4,
          weight: 1,
          asOf: daysAgo(3).toISOString(),
          value: 49,
          reference: 48.7,
          usableUntil: daysAgo(-87).toISOString(),
        },
      ],
      missingBloodMarkers: [...PHENOAGE_MARKERS],
      computedAt: now.toISOString(),
    });
  });

  it('falls back to cycling VO₂max', () => {
    const estimate = estimateBiologicalAge(inputs({ vo2maxRunning: null, vo2maxCycling: 47 }), now);
    expect(estimate?.years).toBe(45);
    expect(estimate?.inputs[0]).toBe('vo2maxBike');
  });

  it('lowers confidence for a reading between 30 and 90 days old', () => {
    expect(estimateBiologicalAge(inputs({ vo2maxMeasuredAt: daysAgo(60) }), now)?.confidence).toBe(
      0.6,
    );
  });

  it('gives no estimate without the data the method needs', () => {
    for (const missing of [
      { birthDate: null },
      { sex: null },
      { sex: 'other' },
      { vo2maxRunning: null },
      { bloodTest: { sampledAt: daysAgo(10), results: FULL_BLOOD_TEST.slice(1) } },
      { bloodTest: { sampledAt: daysAgo(400), results: FULL_BLOOD_TEST } },
      { vo2maxMeasuredAt: null },
      { vo2maxMeasuredAt: daysAgo(120) },
    ]) {
      expect(
        estimateBiologicalAge(inputs({ vo2maxRunning: null, ...missing }), now),
        JSON.stringify(missing),
      ).toBeNull();
    }
  });
});

const restingHrDays = (bpm: number, days: number) =>
  Array.from({ length: days }, (_, index) => ({ date: daysAgo(index), restingHr: bpm }));

describe('bloodTestWeight', () => {
  it('weighs 0.5 up to 90 days, then fades linearly to 0 at 365', () => {
    expect(bloodTestWeight(daysAgo(0), now)).toBe(0.5);
    expect(bloodTestWeight(daysAgo(90), now)).toBe(0.5);
    expect(bloodTestWeight(daysAgo(227.5), now)).toBeCloseTo(0.25, 9);
    expect(bloodTestWeight(daysAgo(365), now)).toBe(0);
    expect(bloodTestWeight(daysAgo(500), now)).toBe(0);
  });
});

describe('restingHrNorm and restingHrMedian', () => {
  it('reads the NHANES 1999–2008 means by sex and age', () => {
    expect(restingHrNorm(30, 'male')).toBe(71);
    expect(restingHrNorm(65, 'male')).toBe(70);
    expect(restingHrNorm(30, 'female')).toBe(76);
    expect(restingHrNorm(45, 'female')).toBe(73);
  });

  it('takes the median of the last 14 days and needs 7 readings', () => {
    const rows = [
      ...restingHrDays(50, 7),
      { date: daysAgo(8), restingHr: 70 },
      { date: daysAgo(9), restingHr: null },
      { date: daysAgo(20), restingHr: 90 },
    ];
    expect(restingHrMedian(rows, now)).toEqual({ bpm: 50, asOf: daysAgo(0) });
    expect(restingHrMedian(restingHrDays(50, 6), now)).toBeNull();
  });
});

describe('confidenceBand', () => {
  it('splits at 0.5 and 0.8', () => {
    expect(confidenceBand(0.36)).toBe('low');
    expect(confidenceBand(0.6)).toBe('medium');
    expect(confidenceBand(0.8)).toBe('high');
  });
});

describe('estimateBiologicalAge v2 (ADR-166)', () => {
  const freshBlood = { sampledAt: daysAgo(30), results: FULL_BLOOD_TEST };

  it('blends a fresh full blood test half and half with the fitness age', () => {
    const estimate = estimateBiologicalAge(inputs({ bloodTest: freshBlood }), now)!;
    expect(estimate.contributions).toEqual([
      {
        key: 'vo2max',
        years: -1.4,
        weight: 0.5,
        asOf: daysAgo(3).toISOString(),
        value: 49,
        reference: 48.7,
        usableUntil: daysAgo(-87).toISOString(),
      },
      { key: 'phenoAge', years: -7.3, weight: 0.5, asOf: daysAgo(30).toISOString() },
    ]);
    expect(estimate.years).toBe(32); // 36.4 − (1.4 + 7.3) / 2, PhenoAge 29.04 by hand
    expect(estimate.confidence).toBe(0.95);
    expect(estimate.confidenceBand).toBe('high');
    expect(estimate.missingBloodMarkers).toEqual([]);
    expect(estimate.inputs).toEqual(['vo2maxRun', 'sex', 'birthDate']);
  });

  it('lets an older test count less', () => {
    const estimate = estimateBiologicalAge(
      inputs({ bloodTest: { ...freshBlood, sampledAt: daysAgo(227.5) } }),
      now,
    )!;
    expect(estimate.contributions.map((entry) => entry.weight)).toEqual([0.75, 0.25]);
    expect(estimate.years).toBe(34); // 36.4 − 0.75 × 1.4 − 0.25 × 7.3 = 33.5
  });

  it('gives the age from PhenoAge alone, with a lower confidence', () => {
    const estimate = estimateBiologicalAge(
      inputs({ vo2maxRunning: null, sex: null, bloodTest: freshBlood }),
      now,
    )!;
    expect(estimate.years).toBe(29);
    expect(estimate.contributions).toEqual([
      { key: 'phenoAge', years: -7.3, weight: 1, asOf: daysAgo(30).toISOString() },
    ]);
    expect(estimate.confidence).toBe(0.6);
    expect(estimate.confidenceBand).toBe('medium');
    expect(estimate.inputs).toEqual(['birthDate']);
    const old = estimateBiologicalAge(
      inputs({ vo2maxRunning: null, bloodTest: { ...freshBlood, sampledAt: daysAgo(227.5) } }),
      now,
    )!;
    expect(old.confidence).toBe(0.3);
    expect(old.confidenceBand).toBe('low');
  });

  it('reports the missing markers and keeps the fitness age', () => {
    const estimate = estimateBiologicalAge(
      inputs({ bloodTest: { ...freshBlood, results: FULL_BLOOD_TEST.slice(2) } }),
      now,
    )!;
    expect(estimate.years).toBe(35);
    expect(estimate.missingBloodMarkers).toEqual(['albumin', 'creatinine']);
    expect(estimate.contributions.map((entry) => entry.key)).toEqual(['vo2max']);
  });

  it('adds the resting HR adjustment, capped at two years', () => {
    const low = estimateBiologicalAge(inputs({ restingHr: restingHrDays(40, 14) }), now)!;
    expect(low.contributions[1]).toEqual({
      key: 'restingHr',
      years: -2,
      weight: 1,
      asOf: daysAgo(0).toISOString(),
      value: 40,
      reference: 71,
    });
    expect(low.years).toBe(33);
    expect(low.confidence).toBe(0.95);

    const high = estimateBiologicalAge(inputs({ restingHr: restingHrDays(120, 14) }), now)!;
    expect(high.contributions[1].years).toBe(2);
    expect(high.years).toBe(37);

    // 60 vs the 71 norm: 11 × ln(1.09) / 0.090165 / 10 ≈ 1.05 years younger.
    const mild = estimateBiologicalAge(inputs({ restingHr: restingHrDays(60, 14) }), now)!;
    expect(mild.contributions[1].years).toBe(-1.1);
  });

  it('never estimates from the resting HR alone', () => {
    expect(
      estimateBiologicalAge(inputs({ vo2maxRunning: null, restingHr: restingHrDays(50, 14) }), now),
    ).toBeNull();
  });
});
