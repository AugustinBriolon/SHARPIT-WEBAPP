import { describe, expect, it } from 'vitest';
import {
  dueReassessments,
  isFollowedCondition,
  reassessmentDue,
  reassessmentQuestion,
  silenceThresholdDays,
  type ReassessmentNote,
} from './reassessment-due';

const NOW = new Date('2026-09-13T10:00:00.000Z');

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 86_400_000).toISOString();
}

function note(overrides: Partial<ReassessmentNote> = {}): ReassessmentNote {
  return {
    id: 'note-1',
    title: 'Tendinite genou droit',
    category: 'PAIN',
    status: 'ACTIVE',
    severity: 5,
    resolvedAt: null,
    checkins: [{ createdAt: daysAgo(1) }],
    ...overrides,
  };
}

describe('isFollowedCondition', () => {
  it('follows active pain and injuries', () => {
    expect(isFollowedCondition(note())).toBe(true);
    expect(isFollowedCondition(note({ category: 'INJURY', status: 'MONITORING' }))).toBe(true);
  });

  it('leaves resolved or non-symptomatic entries alone', () => {
    expect(isFollowedCondition(note({ resolvedAt: daysAgo(2) }))).toBe(false);
    expect(isFollowedCondition(note({ status: 'RESOLVED' }))).toBe(false);
    expect(isFollowedCondition(note({ category: 'POSTURE' }))).toBe(false);
  });
});

describe('silenceThresholdDays', () => {
  it('asks sooner when it hurts more', () => {
    expect(silenceThresholdDays(8)).toBe(3);
    expect(silenceThresholdDays(4)).toBe(5);
    expect(silenceThresholdDays(1)).toBe(7);
    // Quiet four weeks and more: every two weeks (ADR-180).
    expect(silenceThresholdDays(1, 'ACTIVE', 30)).toBe(14);
    expect(silenceThresholdDays(1, 'ACTIVE', 10)).toBe(7);
    expect(silenceThresholdDays(null)).toBe(5);
  });
});

describe('reassessmentDue', () => {
  it('asks after a session the athlete actually did', () => {
    const due = reassessmentDue({
      note: note({ checkins: [{ createdAt: daysAgo(3) }] }),
      lastRealisedSessionAt: daysAgo(1),
      now: NOW,
    });

    expect(due).toMatchObject({ trigger: 'after_session', noteId: 'note-1' });
  });

  it('stops asking once the athlete answered since that session', () => {
    expect(
      reassessmentDue({
        note: note({ checkins: [{ createdAt: daysAgo(0) }] }),
        lastRealisedSessionAt: daysAgo(1),
        now: NOW,
      }),
    ).toBeNull();
  });

  it('asks again after too long a silence, even with no session', () => {
    const due = reassessmentDue({
      note: note({ severity: 7, checkins: [{ createdAt: daysAgo(4) }] }),
      lastRealisedSessionAt: null,
      now: NOW,
    });

    expect(due).toMatchObject({ trigger: 'silence', daysSinceLastObservation: 4 });
  });

  it('stays quiet while the silence is still acceptable', () => {
    expect(
      reassessmentDue({
        note: note({ severity: 2, checkins: [{ createdAt: daysAgo(4) }] }),
        lastRealisedSessionAt: null,
        now: NOW,
      }),
    ).toBeNull();
  });

  it('never asks about something that no longer constrains training', () => {
    expect(
      reassessmentDue({
        note: note({ status: 'RESOLVED', checkins: [] }),
        lastRealisedSessionAt: daysAgo(1),
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe('a zone that has gone quiet', () => {
  const session = daysAgo(0.1);

  it('is no longer asked about after every session', () => {
    const quiet = note({ severity: 2, checkins: [{ createdAt: daysAgo(3) }] });
    expect(reassessmentDue({ note: quiet, lastRealisedSessionAt: session, now: NOW })).toBeNull();
    const watched = note({ status: 'MONITORING', checkins: [{ createdAt: daysAgo(3) }] });
    expect(reassessmentDue({ note: watched, lastRealisedSessionAt: session, now: NOW })).toBeNull();
  });

  it('still gets its question at a slower beat', () => {
    const quiet = note({ severity: 2, checkins: [{ createdAt: daysAgo(8) }] });
    expect(
      reassessmentDue({ note: quiet, lastRealisedSessionAt: session, now: NOW })?.trigger,
    ).toBe('silence');
    const watched = (days: number) =>
      note({ status: 'MONITORING', checkins: [{ createdAt: daysAgo(days) }] });
    expect(
      reassessmentDue({ note: watched(10), lastRealisedSessionAt: session, now: NOW }),
    ).toBeNull();
    expect(
      reassessmentDue({ note: watched(14), lastRealisedSessionAt: session, now: NOW })?.trigger,
    ).toBe('silence');
  });

  it('is asked after the session again once it hurts', () => {
    const flared = note({ severity: 5, checkins: [{ createdAt: daysAgo(3) }] });
    expect(
      reassessmentDue({ note: flared, lastRealisedSessionAt: session, now: NOW })?.trigger,
    ).toBe('after_session');
  });
});

describe('dueReassessments', () => {
  it('puts the most severe first', () => {
    const notes = [
      note({ id: 'mild', severity: 2, checkins: [{ createdAt: daysAgo(30) }] }),
      note({ id: 'bad', severity: 8, checkins: [{ createdAt: daysAgo(30) }] }),
    ];

    expect(
      dueReassessments({ notes, lastRealisedSessionAt: null, now: NOW }).map((d) => d.noteId),
    ).toEqual(['bad', 'mild']);
  });
});

describe('reassessmentQuestion', () => {
  it('says why it is asking now', () => {
    expect(
      reassessmentQuestion({
        noteId: 'n',
        noteTitle: 'Genou droit',
        trigger: 'after_session',
        daysSinceLastObservation: 2,
        suggestedSeverity: 4,
      }),
    ).toBe('Comment va « Genou droit » après cette séance ?');

    expect(
      reassessmentQuestion({
        noteId: 'n',
        noteTitle: 'Genou droit',
        trigger: 'silence',
        daysSinceLastObservation: 6,
        suggestedSeverity: 4,
      }),
    ).toBe('Pas de nouvelles de « Genou droit » depuis 6 jours. Où en est-ce ?');
  });
});

describe('posture and mobility zones (ADR-178)', () => {
  const now = new Date('2026-12-04T08:00:00.000Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const posture = (over: Partial<ReassessmentNote> = {}): ReassessmentNote => ({
    id: 'p1',
    title: 'Épaules enroulées',
    category: 'POSTURE',
    status: 'ACTIVE',
    severity: 4,
    resolvedAt: null,
    startDate: daysAgo(31),
    checkins: [],
    ...over,
  });

  it('asks about a zone never followed up a month after it was declared', () => {
    const due = reassessmentDue({ note: posture(), lastRealisedSessionAt: daysAgo(0), now });
    expect(due?.trigger).toBe('silence');
    expect(due && reassessmentQuestion(due)).toContain('Plus libre, pareil ou plus raide');
  });

  it('never asks after a session, and waits for the month', () => {
    const note = posture({ startDate: daysAgo(90), checkins: [{ createdAt: daysAgo(10) }] });
    expect(reassessmentDue({ note, lastRealisedSessionAt: daysAgo(0), now })).toBeNull();
  });

  it('asks a quiet or watched zone every two months only', () => {
    const quiet = posture({ severity: 1, checkins: [{ createdAt: daysAgo(45) }] });
    expect(reassessmentDue({ note: quiet, lastRealisedSessionAt: null, now })).toBeNull();
    const later = posture({ status: 'MONITORING', checkins: [{ createdAt: daysAgo(61) }] });
    expect(reassessmentDue({ note: later, lastRealisedSessionAt: null, now })?.trigger).toBe(
      'silence',
    );
  });

  it('asks nothing once the zone is resolved', () => {
    const note = posture({ status: 'RESOLVED', resolvedAt: daysAgo(2) });
    expect(reassessmentDue({ note, lastRealisedSessionAt: null, now })).toBeNull();
  });
});
