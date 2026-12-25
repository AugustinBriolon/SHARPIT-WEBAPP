import { describe, expect, it } from 'vitest';
import type { BikeWorkSummary } from '@sharpit/server/lib/coach/plan/bike-work-blocks';
import {
  computeSessionCompliance,
  computeStrengthReading,
  sessionDurationReading,
  type ComputedComplianceInput,
} from './computed-compliance';

const BASE: ComputedComplianceInput = {
  plannedDurationMin: 60,
  actualDurationSec: 3600,
  intensity: 'ENDURANCE',
  intensityPct: 68,
  work: null,
  locale: 'fr',
  origin: 'strava',
};

function work(over: Partial<BikeWorkSummary>): BikeWorkSummary {
  return {
    ftpW: 250,
    targetWatts: 213,
    targetPctFtp: 85,
    workFloorWatts: 193,
    workFloorPctFtp: 77,
    totalWorkSec: 45 * 60,
    workAvgWatts: 213,
    workAvgPctFtp: 85,
    blocks: [],
    plannedWorkMin: 45,
    prescription: { ftpPct: 85, reps: 3, repDurationMin: 15, plannedWorkMin: 45 },
    ...over,
  };
}

describe('computeSessionCompliance', () => {
  it('scores 100 a ride of the planned duration inside its intensity band', () => {
    expect(computeSessionCompliance(BASE)).toMatchObject({
      complianceScore: 100,
      verdict: 'AS_PLANNED',
      summary: 'Séance réalisée comme prévu.',
    });
  });

  it('never counts a longer recovery against a sprint session (ADR-234)', () => {
    const sprints = { ...BASE, intensityPct: null, intensity: 'VO2MAX' as const, isSprint: true };
    expect(computeSessionCompliance({ ...sprints, actualDurationSec: 75 * 60 })).toMatchObject({
      complianceScore: 100,
      verdict: 'AS_PLANNED',
    });
    expect(computeSessionCompliance({ ...sprints, actualDurationSec: 30 * 60 })?.verdict).toBe(
      'SHORTER',
    );
  });

  it('reads a ride cut by a quarter as shorter, and says by how much', () => {
    const reading = computeSessionCompliance({ ...BASE, actualDurationSec: 45 * 60 });
    expect(reading?.verdict).toBe('SHORTER');
    expect(reading?.complianceScore).toBe(82);
    expect(reading?.remarks[0]).toBe('Durée : 45 min pour 60 min prévues (-25 %).');
  });

  it('reads an endurance ride ridden at tempo as harder', () => {
    const reading = computeSessionCompliance({ ...BASE, intensityPct: 88 });
    expect(reading?.verdict).toBe('HARDER');
    expect(reading?.complianceScore).toBe(80);
  });

  it('measures a structured session on its work blocks, against the prescribed target', () => {
    const reading = computeSessionCompliance({
      ...BASE,
      intensity: 'THRESHOLD',
      work: work({ totalWorkSec: 30 * 60, workAvgPctFtp: 78 }),
    });
    expect(reading?.verdict).toBe('EASIER');
    expect(reading?.remarks).toContain('Travail dans la cible : 30 min pour 45 min prévues.');
    expect(reading?.remarks).toContain(
      'Intensité du travail : 78 % de la FTP pour une cible à 85 %.',
    );
    // Duration 100, work volume 50, intensity 72.
    expect(reading?.complianceScore).toBe(74);
  });

  it('falls back on the duration alone without power or an FTP', () => {
    const reading = computeSessionCompliance({ ...BASE, intensityPct: null });
    expect(reading?.complianceScore).toBe(100);
    expect(reading?.remarks).toHaveLength(2);
  });

  it('says the score is computed, not read by the coach', () => {
    expect(computeSessionCompliance(BASE)?.remarks.at(-1)).toContain('sans lecture du coach');
    expect(computeSessionCompliance({ ...BASE, locale: 'en' })?.summary).toBe(
      'Session done as planned.',
    );
  });

  it('names why no model read it (ADR-196)', () => {
    expect(computeSessionCompliance(BASE)?.remarks.at(-1)).toContain('Strava seul');
    expect(computeSessionCompliance({ ...BASE, origin: 'no-model' })?.remarks.at(-1)).toBe(
      'Note calculée sur tes chiffres, sans lecture du coach.',
    );
  });

  it('gives nothing when the plan holds nothing to measure against', () => {
    expect(
      computeSessionCompliance({ ...BASE, plannedDurationMin: null, intensity: null }),
    ).toBeNull();
  });
});

describe('sessionDurationReading (ADR-191)', () => {
  it('counts a skipped cool-down at a third of its minutes', () => {
    // 75 min planned, 65 done, the 10 missing are the cool-down: 3.3 min really missing.
    const reading = sessionDurationReading({
      plannedDurationMin: 75,
      actualDurationSec: 65 * 60,
      plannedCooldownSec: 600,
    });

    expect(reading?.gap).toBeCloseTo(-4.44, 1);
    expect(reading?.score).toBe(93);
  });

  it('counts in full what the session missed beyond its cool-down', () => {
    const reading = sessionDurationReading({
      plannedDurationMin: 75,
      actualDurationSec: 55 * 60,
      plannedCooldownSec: 600,
    });

    // 20 short: 10 of work at full weight, 10 of cool-down at a third.
    expect(reading?.gap).toBeCloseTo(-17.78, 1);
  });

  it('keeps a session without a cool-down read as before', () => {
    const reading = sessionDurationReading({ plannedDurationMin: 60, actualDurationSec: 54 * 60 });

    expect(reading?.gap).toBeCloseTo(-10, 5);
  });

  it('keeps a ride whose only cut is its cool-down from reading shorter', () => {
    const analysis = computeSessionCompliance({
      ...BASE,
      plannedDurationMin: 75,
      actualDurationSec: 63 * 60,
      plannedCooldownSec: 600,
    });

    expect(analysis?.verdict).toBe('AS_PLANNED');
  });
});

describe('computeStrengthReading (ADR-196)', () => {
  const STRENGTH = {
    prescribedCount: 4,
    realizedCount: 3,
    matchedCount: 3,
    missing: ['Fentes'],
    extra: [],
    volumeRatio: 0.9,
    score: 79,
  };

  it('reads the sets, never the minutes', () => {
    const reading = computeStrengthReading(STRENGTH, 'fr', 'no-model');

    expect(reading).toMatchObject({ complianceScore: 79, verdict: 'AS_PLANNED' });
    expect(reading.remarks).toEqual([
      'Exercices faits : 3 sur 4 prévus.',
      'Non faits : Fentes.',
      'Volume des exercices faits : 90 % du prescrit.',
      'Note calculée sur tes chiffres, sans lecture du coach.',
    ]);
  });

  it('calls a session far from its sets different, not shorter', () => {
    const reading = computeStrengthReading(
      { ...STRENGTH, matchedCount: 1, score: 40 },
      'en',
      'no-model',
    );

    expect(reading.verdict).toBe('DIFFERENT');
    expect(reading.summary).toBe('Session different from the plan.');
  });
});
