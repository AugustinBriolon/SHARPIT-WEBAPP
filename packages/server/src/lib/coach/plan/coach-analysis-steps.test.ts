import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));

const { buildBrickLegBlock, formatPlannedStepLine } = await import('./coach-analysis');

describe('formatPlannedStepLine (ADR-191)', () => {
  it('marks the work with its target', () => {
    expect(
      formatPlannedStepLine({
        key: '1-0',
        label: 'Bloc',
        detail: '3 min',
        target: '4:50–5:05/km',
        group: '1',
        repeat: 5,
        kind: 'interval',
        notes: null,
      }),
    ).toBe('- [TRAVAIL] Bloc 3 min (×5) · cible 4:50–5:05/km');
  });

  it('marks an edge with its guide, never as a target', () => {
    expect(
      formatPlannedStepLine({
        key: '0-0',
        label: 'Échauffement',
        detail: '15 min',
        target: null,
        guideCeiling: 'max 5:38/km',
        guideFeel: 'RPE 2–4 · monte progressivement',
        group: '0',
        repeat: 1,
        kind: 'warmup',
        notes: null,
      }),
    ).toBe(
      '- [bord] Échauffement 15 min · repère max 5:38/km, au ressenti (RPE 2–4 · monte progressivement)',
    );
  });
});

describe('buildBrickLegBlock (ADR-191)', () => {
  it('lists the leg steps with the work and its edges', () => {
    const leg = {
      type: 'RUN',
      intensity: 'TEMPO',
      durationMin: 40,
      brickGroupId: 'brick-1',
      endurancePrescription: {
        version: 1,
        sport: 'RUN',
        blocks: [
          {
            kind: 'step',
            step: {
              kind: 'warmup',
              duration: { type: 'time', seconds: 600 },
              target: { metric: 'none' },
            },
          },
          {
            kind: 'step',
            step: {
              kind: 'interval',
              duration: { type: 'time', seconds: 1800 },
              target: { metric: 'pace', pctMin: 97.5, pctMax: 102.5 },
            },
          },
        ],
      },
      activity: { type: 'RUN', rpe: null, feeling: null, notes: null, strengthSets: [] },
    } as unknown as Parameters<typeof buildBrickLegBlock>[0]['leg'];

    const block = buildBrickLegBlock({
      leg,
      index: 1,
      description: null,
      ftpW: null,
      thresholds: {
        runThresholdPaceSecPerKm: 270,
        swimCssSecPer100m: null,
        ftpW: null,
        lthr: null,
        maxHr: null,
      },
      workSummary: null,
    });

    expect(block).toContain('Étapes prévues :');
    expect(block).toMatch(/\[TRAVAIL\].*cible/);
    expect(block).toMatch(/\[bord\].*repère/);
  });
});
