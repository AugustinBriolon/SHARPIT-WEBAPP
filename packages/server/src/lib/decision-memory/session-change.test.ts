import { describe, expect, it } from 'vitest';

import { changeFromAcceptedAction, mapChangesFromActions } from './session-change';

const recalibration = {
  direction: 'UP',
  changeSummary: 'Endurance 45 min → Tempo 40 min',
  why: 'Ta nuit et ta VFC permettent plus.',
  fromIntensity: 'endurance',
  toIntensity: 'tempo',
  fromDurationMin: 45,
  toDurationMin: 40,
  fromLoad: 42,
  toLoad: 55,
};

describe('session change', () => {
  it('reads the before and the after an accepted recalibration froze', () => {
    const change = changeFromAcceptedAction({
      occurredAt: new Date('2026-11-29T07:12:00Z'),
      snapshotContext: { confidence: 0.8, morningRecalibration: recalibration },
    });
    expect(change).toMatchObject({
      kind: 'MORNING_RECALIBRATION',
      direction: 'UP',
      summary: 'Endurance 45 min → Tempo 40 min',
      from: { intensity: 'endurance', durationMin: 45, load: 42, description: null },
      to: { intensity: 'tempo', durationMin: 40, load: 55 },
      at: '2026-11-29T07:12:00.000Z',
    });
  });

  it('says nothing for a decision that was no recalibration', () => {
    expect(
      changeFromAcceptedAction({ occurredAt: new Date(), snapshotContext: { confidence: 1 } }),
    ).toBeNull();
    expect(changeFromAcceptedAction({ occurredAt: new Date(), snapshotContext: null })).toBeNull();
  });

  it('keeps the newest change per session', () => {
    const newest = {
      ...recalibration,
      changeSummary: 'Tempo 40 min → Endurance 30 min',
      direction: 'DOWN',
    };
    const changes = mapChangesFromActions([
      {
        resultingPlannedSessionId: 's1',
        occurredAt: new Date('2026-11-29T08:00:00Z'),
        snapshotContext: { morningRecalibration: newest },
      },
      {
        resultingPlannedSessionId: 's1',
        occurredAt: new Date('2026-11-28T08:00:00Z'),
        snapshotContext: { morningRecalibration: recalibration },
      },
      {
        resultingPlannedSessionId: null,
        occurredAt: new Date(),
        snapshotContext: { morningRecalibration: recalibration },
      },
    ]);
    expect(changes.size).toBe(1);
    expect(changes.get('s1')?.summary).toBe('Tempo 40 min → Endurance 30 min');
  });
});
