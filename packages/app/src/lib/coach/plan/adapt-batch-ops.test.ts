import { describe, expect, it } from 'vitest';
import type { AdaptChange } from './adapt-types';
import { buildAdaptBatchOps, type AdaptExistingSession } from './adapt-batch-ops';

const change = (over: Partial<AdaptChange>): AdaptChange => ({
  action: 'MODIFY',
  sessionId: 's1',
  date: null,
  type: null,
  intensity: null,
  title: null,
  description: null,
  strengthPrescription: null,
  endurancePrescription: null,
  durationMin: null,
  load: null,
  reason: 'test',
  decisionId: null,
  ...over,
});

const twentyMinTempo = {
  blocks: [
    { steps: [{ kind: 'warmup' as const, minutes: 15 }] },
    { steps: [{ kind: 'interval' as const, minutes: 20, effort: 'TEMPO' as const }] },
    { steps: [{ kind: 'cooldown' as const, minutes: 10 }] },
  ],
};

describe('buildAdaptBatchOps keeps a session coherent (ADR-184)', () => {
  it('rewrites the intensity and title of a modified session its new steps contradict', () => {
    const existing = new Map<string, AdaptExistingSession>([
      [
        's1',
        { type: 'RUN', description: null, intensity: 'ENDURANCE', title: 'Course · Endurance' },
      ],
    ]);
    const [op] = buildAdaptBatchOps(
      [change({ endurancePrescription: twentyMinTempo })],
      existing,
      null,
    );
    expect(op).toMatchObject({
      op: 'update',
      data: { intensity: 'TEMPO', title: 'Course · Tempo' },
    });
  });

  it('writes neither when the steps agree with the session', () => {
    const existing = new Map<string, AdaptExistingSession>([
      ['s1', { type: 'RUN', description: null, intensity: 'TEMPO', title: 'Tempo du jeudi' }],
    ]);
    const [op] = buildAdaptBatchOps(
      [change({ endurancePrescription: twentyMinTempo })],
      existing,
      null,
    );
    expect(op?.op === 'update' && op.data).not.toHaveProperty('title');
    expect(op?.op === 'update' && op.data).not.toHaveProperty('intensity');
  });

  it('creates an added session with the intensity its steps hold', () => {
    const [op] = buildAdaptBatchOps(
      [
        change({
          action: 'ADD',
          sessionId: null,
          date: '2026-12-08',
          type: 'RUN',
          intensity: 'ENDURANCE',
          title: 'Course · Endurance',
          endurancePrescription: twentyMinTempo,
        }),
      ],
      new Map(),
      null,
    );
    expect(op).toMatchObject({
      op: 'create',
      payload: { intensity: 'TEMPO', title: 'Course · Tempo' },
    });
  });
});
