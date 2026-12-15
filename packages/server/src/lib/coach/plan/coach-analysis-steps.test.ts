import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));

const { formatPlannedStepLine } = await import('./coach-analysis');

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
