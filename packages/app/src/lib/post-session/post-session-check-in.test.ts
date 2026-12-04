import { describe, expect, it } from 'vitest';
import type { ReassessmentNote } from '@sharpit/app/lib/physical-health/reassessment-due';
import {
  chooseNextMorningCheck,
  choosePostSessionCheckIn,
  feelingAnswerValue,
  inAthleteVoice,
  painAnswerSeverity,
  postSessionAdaptFocus,
  type CheckInSession,
} from './post-session-check-in';

const NOW = new Date('2026-11-30T18:00:00.000Z');
const SESSION_START = '2026-11-30T16:00:00.000Z';

function session(overrides: Partial<CheckInSession> = {}): CheckInSession {
  return {
    activityId: 'act-1',
    startedAt: SESSION_START,
    feeling: null,
    name: 'ta course seuil',
    ...overrides,
  };
}

function note(overrides: Partial<ReassessmentNote> = {}): ReassessmentNote {
  return {
    id: 'note-1',
    title: 'Genou droit',
    category: 'PAIN',
    status: 'ACTIVE',
    severity: 3,
    resolvedAt: null,
    checkins: [{ createdAt: '2026-11-28T08:00:00.000Z' }],
    ...overrides,
  };
}

describe('choosePostSessionCheckIn', () => {
  it('asks about an open pain with no reading since the session started', () => {
    expect(
      choosePostSessionCheckIn({ session: session(), notes: [note()], now: NOW, locale: 'fr' }),
    ).toEqual({
      kind: 'pain',
      activityId: 'act-1',
      noteId: 'note-1',
      noteTitle: 'Genou droit',
      question: 'Et « Genou droit » après ta course seuil ?',
    });
  });

  it('asks about the worst pain first', () => {
    const checkIn = choosePostSessionCheckIn({
      session: session(),
      notes: [note(), note({ id: 'note-2', title: 'Tendon d’Achille', severity: 6 })],
      now: NOW,
      locale: 'fr',
    });
    expect(checkIn).toMatchObject({ kind: 'pain', noteId: 'note-2' });
  });

  it('skips a pain already read since the session started', () => {
    const checkIn = choosePostSessionCheckIn({
      session: session(),
      notes: [note({ checkins: [{ createdAt: '2026-11-30T17:30:00.000Z' }] })],
      now: NOW,
      locale: 'fr',
    });
    expect(checkIn).toEqual({
      kind: 'feeling',
      activityId: 'act-1',
      question: 'Comment tu as senti ta course seuil ?',
    });
  });

  it('ignores a mobility note or a resolved pain', () => {
    const checkIn = choosePostSessionCheckIn({
      session: session(),
      notes: [note({ category: 'MOBILITY' }), note({ id: 'n3', resolvedAt: '2026-11-20' })],
      now: NOW,
      locale: 'en',
    });
    expect(checkIn).toMatchObject({ kind: 'feeling', question: 'How did ta course seuil feel?' });
  });

  it('asks nothing when no pain is owed and the feeling is already given', () => {
    expect(
      choosePostSessionCheckIn({
        session: session({ feeling: 'Bien' }),
        notes: [],
        now: NOW,
        locale: 'fr',
      }),
    ).toBeNull();
  });
});

describe('answers', () => {
  it('maps each pain button to a point of the 0–10 scale', () => {
    expect(['none', 'light', 'clear', 'pain'].map(painAnswerSeverity)).toEqual([0, 2, 5, 8]);
    expect(painAnswerSeverity('nope')).toBeNull();
  });

  it('maps each feeling button to a stored feeling word', () => {
    expect(['good', 'okay', 'hard', 'very_hard'].map(feelingAnswerValue)).toEqual([
      'Bien',
      'Correct',
      'Mal',
      'Très mal',
    ]);
  });
});

describe('postSessionAdaptFocus', () => {
  const base = { sessionName: 'ta course seuil', nextDemanding: false, locale: 'fr' as const };

  it('adapts at the protect threshold even with nothing demanding next', () => {
    expect(
      postSessionAdaptFocus({
        ...base,
        answers: { pain: { title: 'Genou droit', before: 5, after: 5 }, feeling: null },
      }),
    ).toBe(
      'Après ma course seuil, « Genou droit » est à 5/10. Allège la suite de ma semaine pour la ' +
        'ménager, en gardant les séances clés si c’est raisonnable.',
    );
  });

  it('adapts a worse but light pain only before a demanding session', () => {
    const answers = { pain: { title: 'Genou droit', before: 0, after: 2 }, feeling: null };
    expect(postSessionAdaptFocus({ ...base, answers })).toBeNull();
    expect(postSessionAdaptFocus({ ...base, answers, nextDemanding: true })).toContain('2/10');
  });

  it('leaves a steady light pain alone', () => {
    const answers = { pain: { title: 'Genou droit', before: 2, after: 2 }, feeling: null };
    expect(postSessionAdaptFocus({ ...base, answers, nextDemanding: true })).toBeNull();
  });

  it('adapts a « Très mal » always and a « Mal » only before a demanding session', () => {
    expect(postSessionAdaptFocus({ ...base, answers: { pain: null, feeling: 'Très mal' } })).toBe(
      'J’ai trouvé ma course seuil très dure. Allège les deux prochains jours sans surcharge, en ' +
        'gardant les séances clés si c’est raisonnable.',
    );
    expect(postSessionAdaptFocus({ ...base, answers: { pain: null, feeling: 'Mal' } })).toBeNull();
    expect(
      postSessionAdaptFocus({
        ...base,
        nextDemanding: true,
        answers: { pain: null, feeling: 'Mal' },
      }),
    ).toContain('difficile');
  });

  it('says it in English for an English athlete', () => {
    expect(
      postSessionAdaptFocus({
        ...base,
        sessionName: 'your threshold run',
        locale: 'en',
        answers: { pain: null, feeling: 'Très mal' },
      }),
    ).toBe(
      'My threshold run felt very hard. Lighten the next two days, keeping the key sessions if ' +
        'that is reasonable.',
    );
  });

  it('says « mon vélo » for « ton vélo »', () => {
    expect(inAthleteVoice('ton vélo endurance', 'fr')).toBe('mon vélo endurance');
    expect(inAthleteVoice('your strength session', 'en')).toBe('my strength session');
  });

  it('does nothing for a good session', () => {
    expect(postSessionAdaptFocus({ ...base, answers: { pain: null, feeling: 'Bien' } })).toBeNull();
  });
});

describe('chooseNextMorningCheck (ADR-181)', () => {
  // The athlete's day starts at 23:00 UTC (Paris); the morning push goes out at 07:00.
  const TODAY = new Date('2026-12-04T23:00:00.000Z');
  const reading = (createdAt: string, severity: number | null) => ({ createdAt, severity });
  const zone = (id: string, title: string, checkins: ReturnType<typeof reading>[]) => ({
    id,
    title,
    category: 'PAIN',
    resolvedAt: null,
    checkins,
  });
  const ask = (notes: ReturnType<typeof zone>[]) =>
    chooseNextMorningCheck({
      session: { activityId: 'act-1', name: 'ta course seuil' },
      notes,
      todayStartsAt: TODAY,
      locale: 'fr',
    });

  it('asks this morning about a zone read at 3/10 or more yesterday, filed under the session', () => {
    const knee = zone('n1', 'Genou droit', [reading('2026-12-04T18:00:00.000Z', 4)]);
    expect(ask([knee])).toEqual({
      checkIn: {
        kind: 'pain',
        activityId: 'act-1',
        noteId: 'n1',
        noteTitle: 'Genou droit',
        question: 'Après ta course seuil d’hier, où en est la gêne ?',
      },
      zoneTitle: 'Genou droit',
      sessionName: 'ta course seuil',
      eveningSeverity: 4,
    });
  });

  it('asks nothing about a faint zone, one already read this morning, or one not read yesterday', () => {
    expect(ask([zone('n1', 'Genou', [reading('2026-12-04T18:00:00.000Z', 2)])])).toBeNull();
    expect(
      ask([
        zone('n1', 'Genou', [
          reading('2026-12-04T18:00:00.000Z', 4),
          reading('2026-12-05T06:30:00.000Z', 2),
        ]),
      ]),
    ).toBeNull();
    expect(ask([zone('n1', 'Genou', [reading('2026-12-02T18:00:00.000Z', 6)])])).toBeNull();
  });

  it('asks about the worst zone first', () => {
    const knee = zone('n1', 'Genou', [reading('2026-12-04T18:00:00.000Z', 3)]);
    const calf = zone('n2', 'Mollet', [reading('2026-12-04T18:05:00.000Z', 5)]);
    expect(ask([knee, calf])?.checkIn).toMatchObject({ noteId: 'n2' });
  });
});
