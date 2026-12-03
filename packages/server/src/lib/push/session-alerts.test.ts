import { describe, expect, it } from 'vitest';
import {
  missedSessionAlert,
  missedSessionLabel,
  planShare,
  relativeDay,
  sessionDoneAlert,
  sessionName,
  targetStrainLine,
} from '@sharpit/server/lib/push/session-alerts';

const today = '2026-10-01'; // a Thursday

describe('session done alert', () => {
  it('says the session is done, its share of the plan, and when we meet next', () => {
    expect(
      sessionDoneAlert(
        [{ plannedMin: 50, doneSec: 46 * 60 }],
        { type: 'BIKE', intensity: 'ENDURANCE', day: '2026-10-02' },
        today,
      ),
    ).toEqual({
      title: '✅ Séance dans la boîte · 92 % du plan',
      body: 'Demain : ton vélo endurance.',
    });
  });

  it('counts a brick as its legs together', () => {
    const alert = sessionDoneAlert(
      [
        { plannedMin: 60, doneSec: 60 * 60 },
        { plannedMin: 20, doneSec: 16 * 60 },
      ],
      null,
      today,
    );
    expect(alert.title).toBe('✅ 2 séances dans la boîte · 95 % du plan');
    expect(alert.body).toBe('Rien d’autre de prévu : profite de ta récup.');
  });

  it('has a word for a session well short of the plan or well beyond it', () => {
    const next = { type: 'RUN', intensity: 'THRESHOLD', day: today } as const;
    expect(sessionDoneAlert([{ plannedMin: 60, doneSec: 30 * 60 }], next, today).body).toBe(
      'Plus court que prévu, mais c’est fait. Plus tard aujourd’hui : ta course seuil.',
    );
    expect(sessionDoneAlert([{ plannedMin: 60, doneSec: 90 * 60 }], null, today).body).toMatch(
      /^Plus long que prévu : récupère bien\./,
    );
  });

  it('says where the week stands once it holds more than one session', () => {
    const done = [{ plannedMin: 50, doneSec: 50 * 60 }];
    expect(sessionDoneAlert(done, null, today, { week: { done: 3, planned: 5 } }).body).toBe(
      '3 sur 5 cette semaine. Rien d’autre de prévu : profite de ta récup.',
    );
    expect(sessionDoneAlert(done, null, today, { week: { done: 4, planned: 4 } }).body).toMatch(
      /^Semaine bouclée : 4 sur 4\./,
    );
    expect(sessionDoneAlert(done, null, today, { week: { done: 1, planned: 1 } }).body).toBe(
      'Rien d’autre de prévu : profite de ta récup.',
    );
  });

  it('says one remark before what comes next: the plan’s share, then the target, then the week', () => {
    const next = { type: 'BIKE', intensity: 'ENDURANCE', day: '2026-10-02' } as const;
    const week = { done: 3, planned: 5 };
    const target = targetStrainLine('within');
    expect(
      sessionDoneAlert([{ plannedMin: 50, doneSec: 50 * 60 }], next, today, { week, target }).body,
    ).toBe('Cible d’effort du jour atteinte. Demain : ton vélo endurance.');
    expect(
      sessionDoneAlert([{ plannedMin: 60, doneSec: 30 * 60 }], next, today, { week, target }).body,
    ).toBe('Plus court que prévu, mais c’est fait. Demain : ton vélo endurance.');
    expect(targetStrainLine('above', 'en')).toBe('Today’s effort target passed.');
  });

  it('keeps every body within a lock screen’s two lines', () => {
    const next = { type: 'TRIATHLON', intensity: 'THRESHOLD', day: '2026-10-12' } as const;
    const { body } = sessionDoneAlert([{ plannedMin: 60, doneSec: 30 * 60 }], next, today, {
      week: { done: 3, planned: 5 },
      target: targetStrainLine('within'),
    });
    expect(body.length).toBeLessThanOrEqual(90);
  });

  it('leaves the share out when the plan had no duration', () => {
    expect(planShare([{ plannedMin: null, doneSec: 1800 }])).toBeNull();
    expect(sessionDoneAlert([{ plannedMin: null, doneSec: 1800 }], null, today).title).toBe(
      '✅ Séance dans la boîte',
    );
  });

  it('names a session as said aloud', () => {
    expect(sessionName({ type: 'RUN', intensity: 'THRESHOLD' })).toBe('ta course seuil');
    expect(sessionName({ type: 'BIKE', intensity: 'VO2MAX' })).toBe('ton vélo VO2max');
    expect(sessionName({ type: 'SWIM', intensity: null })).toBe('ta natation');
    expect(sessionName({ type: 'STRENGTH', intensity: 'TEMPO' })).toBe('ta séance de muscu');
  });

  it('says when, as the athlete would', () => {
    expect(relativeDay(today, today)).toBe('aujourd’hui');
    expect(relativeDay('2026-10-02', today)).toBe('demain');
    expect(relativeDay('2026-10-04', today)).toBe('dimanche');
    expect(relativeDay('2026-10-12', today)).toBe('le 12 oct.');
  });
});

describe('missed session alert', () => {
  it('regrets the session and offers to rework the week', () => {
    const missed = [{ type: 'RUN', intensity: 'THRESHOLD', brickGroupId: null }] as const;
    expect(missedSessionAlert(missed)).toEqual({
      title: 'Dommage pour hier',
      body: 'Ta course seuil n’a pas eu lieu. On réorganise ta semaine ensemble ?',
    });
    expect(missedSessionLabel(missed)).toBe('Course seuil');
  });

  it('names a brick by its chain', () => {
    const brick = [
      { type: 'BIKE', intensity: 'ENDURANCE', brickGroupId: 'b1' },
      { type: 'RUN', intensity: 'TEMPO', brickGroupId: 'b1' },
    ] as const;
    expect(missedSessionAlert(brick).body).toBe(
      'Ton enchaînement vélo → course n’a pas eu lieu. On réorganise ta semaine ensemble ?',
    );
    expect(missedSessionLabel(brick)).toBe('Brick vélo → course');
  });

  it('counts separate sessions', () => {
    expect(
      missedSessionAlert([
        { type: 'SWIM', intensity: null, brickGroupId: null },
        { type: 'STRENGTH', intensity: null, brickGroupId: null },
      ]).body,
    ).toBe('Tes 2 séances n’ont pas eu lieu. On réorganise ta semaine ensemble ?');
  });
});

describe('in English', () => {
  it('says the session done and the next one in English word order', () => {
    expect(
      sessionDoneAlert(
        [{ plannedMin: 50, doneSec: 46 * 60 }],
        { type: 'BIKE', intensity: 'ENDURANCE', day: '2026-10-02' },
        today,
        { week: { done: 3, planned: 5 } },
        'en',
      ),
    ).toEqual({
      title: '✅ Session in the bag · 92% of the plan',
      body: '3 of 5 this week. Tomorrow: your endurance ride.',
    });
  });

  it('names a missed session and its catch-up label', () => {
    const missed = [{ type: 'RUN' as const, intensity: 'THRESHOLD' as const, brickGroupId: null }];
    expect(missedSessionAlert(missed, 'en')).toEqual({
      title: 'Shame about yesterday',
      body: 'Your threshold run didn’t happen. Shall we rework your week together?',
    });
    expect(missedSessionLabel(missed, 'en')).toBe('Threshold run');
    expect(sessionName({ type: 'RUN', intensity: 'VO2MAX' }, 'en')).toBe('your VO2max run');
    expect(relativeDay('2026-10-03', today, 'en')).toBe('Saturday');
  });
});
