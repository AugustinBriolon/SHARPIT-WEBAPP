import { describe, expect, it } from 'vitest';
import { PHENOAGE_MARKERS, phenoAge, phenoAgeBiomarkers } from '@sharpit/server/lib/body/phenoage';
import { FULL_BLOOD_TEST } from './blood-test.fixture';

describe('phenoAge', () => {
  // Expected values computed by hand from Levine 2018 Table 1 and the Gompertz form
  // 141.50225 + ln(-0.00553 × ln(1 − M)) / 0.090165, M written out with γ = 0.0076927.
  it('matches the published formula in its own units', () => {
    const markers = {
      albuminGL: 40,
      creatinineUmolL: 80,
      glucoseMmolL: 5,
      crpMgDl: 0.2,
      lymphocytePct: 30,
      mcvFl: 92,
      rdwPct: 13.5,
      alkalinePhosphataseUL: 70,
      wbcThousandPerUl: 6.5,
    };
    expect(phenoAge(markers, 50)).toBeCloseTo(47.2207, 3);
  });

  it('rises by about the chronological age step for the same markers', () => {
    const { markers } = phenoAgeBiomarkers(FULL_BLOOD_TEST);
    expect(phenoAge(markers!, 40)).toBeCloseTo(32.2644, 3);
    expect(phenoAge(markers!, 41) - phenoAge(markers!, 40)).toBeCloseTo(0.0804 / 0.090165, 6);
  });
});

describe('phenoAgeBiomarkers', () => {
  it('converts the French lab units to the formula units', () => {
    const { markers, missing } = phenoAgeBiomarkers(FULL_BLOOD_TEST);
    expect(missing).toEqual([]);
    expect(markers!.creatinineUmolL).toBeCloseTo(79.5615, 3); // 9 mg/L
    expect(markers!.glucoseMmolL).toBeCloseTo(4.9957, 3); // 0.90 g/L
    expect(markers!.crpMgDl).toBeCloseTo(0.1, 9); // 1 mg/L
    expect(markers!.lymphocytePct).toBeCloseTo(33.3333, 3); // 2 of 6 G/L
    expect(markers!.wbcThousandPerUl).toBe(6);
    expect(markers!.albuminGL).toBe(45);
  });

  it('lists the missing markers, a value in a foreign unit included', () => {
    const results = FULL_BLOOD_TEST.filter((result) => result.markerKey !== 'crp').map((result) =>
      result.markerKey === 'albumin' ? { ...result, unit: 'g/dL' } : result,
    );
    expect(phenoAgeBiomarkers(results)).toEqual({ markers: null, missing: ['albumin', 'crp'] });
    expect(phenoAgeBiomarkers([]).missing).toEqual([...PHENOAGE_MARKERS]);
  });
});
