import { describe, expect, it } from 'vitest';
import type { BikeWorkSummary } from '@sharpit/server/lib/coach/plan/bike-work-blocks';
import { computeSessionCompliance, type ComputedComplianceInput } from './computed-compliance';

const BASE: ComputedComplianceInput = {
  plannedDurationMin: 60,
  actualDurationSec: 3600,
  intensity: 'ENDURANCE',
  intensityPct: 68,
  work: null,
  locale: 'fr',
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

  it('gives nothing when the plan holds nothing to measure against', () => {
    expect(
      computeSessionCompliance({ ...BASE, plannedDurationMin: null, intensity: null }),
    ).toBeNull();
  });
});
