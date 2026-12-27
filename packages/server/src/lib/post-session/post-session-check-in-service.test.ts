import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  activity: { findFirst: vi.fn() },
  plannedSession: { findFirst: vi.fn(), findMany: vi.fn() },
  physicalNote: { findMany: vi.fn() },
}));
const health = vi.hoisted(() => ({
  getHealthGrounds: vi.fn().mockResolvedValue([]),
  getHealthCheckins: vi.fn().mockResolvedValue([]),
  saveHealthCheckin: vi.fn(),
}));
const recordPhysicalCheckin = vi.hoisted(() => vi.fn());
const updateActivity = vi.hoisted(() => vi.fn());
const syncManualActivityObservations = vi.hoisted(() => vi.fn());
const onWellnessSubmitted = vi.hoisted(() => vi.fn());

vi.mock('@sharpit/db/client', () => ({ prisma: db }));
vi.mock('@sharpit/server/lib/physical-health/record-checkin', () => ({ recordPhysicalCheckin }));
vi.mock('@sharpit/server/lib/queries/health-grounds', () => health);
vi.mock('@sharpit/server/lib/queries', () => ({ updateActivity }));
vi.mock('@sharpit/server/lib/observation/manual-observation-sync', () => ({
  syncManualActivityObservations,
}));
vi.mock('@sharpit/server/lib/athlete-state/orchestrator', () => ({ onWellnessSubmitted }));
vi.mock('@sharpit/server/lib/push/quiet-hours', () => ({
  // 07:00 in Paris on 5 December: the day started at 23:00 UTC.
  athleteClock: vi.fn().mockResolvedValue({ dayId: '2026-12-05', minute: 7 * 60 }),
}));

const {
  PostSessionAnswerError,
  nextMorningCheckFor,
  painSinceSession,
  postSessionStatus,
  recordPostSessionAnswer,
} = await import('./post-session-check-in-service');

const START = new Date('2026-11-30T16:00:00.000Z');
const NOW = new Date('2026-11-30T18:00:00.000Z');

function followedNote(checkins: { createdAt: string; severity: number | null }[]) {
  return {
    id: 'n1',
    title: 'Genou droit',
    category: 'PAIN' as const,
    status: 'ACTIVE' as const,
    severity: 3,
    resolvedAt: null,
    checkins: checkins.map((checkin) => ({ ...checkin, createdAt: new Date(checkin.createdAt) })),
  };
}

describe('painSinceSession', () => {
  it('pairs the reading since the session with the last one before it', () => {
    const note = followedNote([
      { createdAt: '2026-11-28T08:00:00.000Z', severity: 2 },
      { createdAt: '2026-11-30T17:00:00.000Z', severity: 5 },
    ]);
    expect(painSinceSession([note], START)).toEqual({ title: 'Genou droit', before: 2, after: 5 });
  });

  it('ignores a zone with no reading since the session', () => {
    const note = followedNote([{ createdAt: '2026-11-28T08:00:00.000Z', severity: 2 }]);
    expect(painSinceSession([note], START)).toBeNull();
  });

  it('keeps the worst zone', () => {
    const knee = followedNote([{ createdAt: '2026-11-30T17:00:00.000Z', severity: 2 }]);
    const calf = {
      ...followedNote([{ createdAt: '2026-11-30T17:05:00.000Z', severity: 6 }]),
      id: 'n2',
      title: 'Mollet',
    };
    expect(painSinceSession([knee, calf], START)).toEqual({
      title: 'Mollet',
      before: null,
      after: 6,
    });
  });
});

describe('postSessionStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.activity.findFirst.mockResolvedValue({
      id: 'act-1',
      date: START,
      feeling: null,
      type: 'RUN',
    });
    db.plannedSession.findFirst.mockResolvedValue({ type: 'RUN', intensity: 'THRESHOLD' });
    db.plannedSession.findMany.mockResolvedValue([]);
    db.physicalNote.findMany.mockResolvedValue([]);
  });

  it('asks for the feeling and adapts nothing before any answer', async () => {
    expect(await postSessionStatus('a1', 'act-1', 'fr', NOW)).toEqual({
      checkIn: {
        kind: 'feeling',
        activityId: 'act-1',
        question: 'Comment tu as senti ta course seuil ?',
      },
      adaptFocus: null,
      health: null,
    });
    expect(db.plannedSession.findMany).not.toHaveBeenCalled();
  });

  it('opens the adapter after « Mal » when a key session is due in two days', async () => {
    db.activity.findFirst.mockResolvedValue({
      id: 'act-1',
      date: START,
      feeling: 'Mal',
      type: 'RUN',
    });
    db.plannedSession.findMany.mockResolvedValue([{ isKey: true, intensity: 'ENDURANCE' }]);
    const status = await postSessionStatus('a1', 'act-1', 'fr', NOW);
    expect(status?.checkIn).toBeNull();
    expect(status?.adaptFocus).toBe(
      'J’ai trouvé ma course seuil difficile. Allège les deux prochains jours sans surcharge, en ' +
        'gardant les séances clés si c’est raisonnable.',
    );
  });

  it('leaves « Mal » alone with only easy sessions ahead', async () => {
    db.activity.findFirst.mockResolvedValue({
      id: 'act-1',
      date: START,
      feeling: 'Mal',
      type: 'RUN',
    });
    db.plannedSession.findMany.mockResolvedValue([{ isKey: false, intensity: 'RECOVERY' }]);
    expect((await postSessionStatus('a1', 'act-1', 'fr', NOW))?.adaptFocus).toBeNull();
  });

  it('is null for an activity that is not the athlete’s', async () => {
    db.activity.findFirst.mockResolvedValue(null);
    expect(await postSessionStatus('a1', 'act-x', 'fr', NOW)).toBeNull();
  });
});

describe('recordPostSessionAnswer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.activity.findFirst.mockResolvedValue({
      id: 'act-1',
      date: START,
      feeling: null,
      type: 'RUN',
    });
    db.plannedSession.findFirst.mockResolvedValue(null);
    db.plannedSession.findMany.mockResolvedValue([]);
    db.physicalNote.findMany.mockResolvedValue([]);
  });

  it('records a pain button as a zone check-in on the 0–10 scale', async () => {
    recordPhysicalCheckin.mockResolvedValue({ id: 'n1' });
    await recordPostSessionAnswer(
      'a1',
      { activityId: 'act-1', kind: 'pain', noteId: 'n1', answer: 'clear' },
      'fr',
      NOW,
    );
    expect(recordPhysicalCheckin).toHaveBeenCalledWith('a1', 'n1', { severity: 5, date: NOW });
  });

  it('records a feeling button as the session feeling and refreshes the day', async () => {
    updateActivity.mockResolvedValue({ id: 'act-1', date: START });
    await recordPostSessionAnswer(
      'a1',
      { activityId: 'act-1', kind: 'feeling', answer: 'very_hard' },
      'fr',
      NOW,
    );
    expect(updateActivity).toHaveBeenCalledWith('a1', 'act-1', { feeling: 'Très mal' });
    expect(syncManualActivityObservations).toHaveBeenCalled();
    expect(onWellnessSubmitted).toHaveBeenCalledWith('a1', expect.any(String));
  });

  it('rejects an unknown button or a pain answer without its zone', async () => {
    await expect(
      recordPostSessionAnswer('a1', { activityId: 'act-1', kind: 'feeling', answer: 'meh' }, 'fr'),
    ).rejects.toEqual(new PostSessionAnswerError(400));
    await expect(
      recordPostSessionAnswer('a1', { activityId: 'act-1', kind: 'pain', answer: 'light' }, 'fr'),
    ).rejects.toEqual(new PostSessionAnswerError(400));
  });

  it('is a 404 for a zone that is not the athlete’s', async () => {
    recordPhysicalCheckin.mockResolvedValue(null);
    await expect(
      recordPostSessionAnswer(
        'a1',
        { activityId: 'act-1', kind: 'pain', noteId: 'other', answer: 'none' },
        'fr',
      ),
    ).rejects.toEqual(new PostSessionAnswerError(404));
  });
});

describe('nextMorningCheckFor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('files the morning question under yesterday’s last session', async () => {
    db.activity.findFirst.mockResolvedValueOnce({ id: 'act-9' }).mockResolvedValueOnce({
      id: 'act-9',
      date: new Date('2026-12-04T17:00:00.000Z'),
      feeling: null,
      type: 'RUN',
    });
    db.plannedSession.findFirst.mockResolvedValue(null);
    db.physicalNote.findMany.mockResolvedValue([
      followedNote([{ createdAt: '2026-12-04T19:00:00.000Z', severity: 4 }]),
    ]);

    const checkIn = await nextMorningCheckFor('a1', 'fr', new Date('2026-12-05T06:00:00.000Z'));

    expect(checkIn).toMatchObject({
      checkIn: { kind: 'pain', activityId: 'act-9', noteId: 'n1' },
      zoneTitle: 'Genou droit',
      eveningSeverity: 4,
    });
    expect(db.activity.findFirst.mock.calls[0][0].where.date).toEqual({
      gte: new Date('2026-12-04T00:00:00.000Z'),
      lt: new Date('2026-12-05T00:00:00.000Z'),
    });
  });

  it('asks nothing after a day without a session', async () => {
    db.activity.findFirst.mockResolvedValueOnce(null);
    expect(await nextMorningCheckFor('a1', 'fr', new Date('2026-12-05T06:00:00.000Z'))).toBeNull();
    expect(db.physicalNote.findMany).not.toHaveBeenCalled();
  });
});

describe('recordPostSessionAnswer from the morning sheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('takes a 0–10 reading and says whether the pain settled overnight', async () => {
    recordPhysicalCheckin.mockResolvedValue({
      checkins: [
        { date: new Date('2026-11-30T07:00:00.000Z'), severity: 3 },
        { date: new Date('2026-11-29T18:00:00.000Z'), severity: 4 },
      ],
    });
    db.activity.findFirst.mockResolvedValue({
      id: 'act-1',
      date: START,
      feeling: 'Bien',
      type: 'RUN',
    });
    db.plannedSession.findFirst.mockResolvedValue(null);
    db.plannedSession.findMany.mockResolvedValue([]);
    db.physicalNote.findMany.mockResolvedValue([]);

    const status = await recordPostSessionAnswer(
      'a1',
      { activityId: 'act-1', kind: 'pain', noteId: 'n1', severity: 3 },
      'fr',
      NOW,
    );

    expect(recordPhysicalCheckin).toHaveBeenCalledWith('a1', 'n1', { severity: 3, date: NOW });
    expect(status.overnight).toBe('settled');
  });
});

describe('the condition asked about after a session', () => {
  const asthma = {
    key: 'asthma',
    stage: 'controlled',
    details: null,
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
  };
  const session = { id: 'a1', date: START, feeling: 'Bien', type: 'RUN', rpe: 5, duration: 2700 };

  beforeEach(() => {
    vi.clearAllMocks();
    db.activity.findFirst.mockResolvedValue(session);
    db.plannedSession.findFirst.mockResolvedValue(null);
    db.plannedSession.findMany.mockResolvedValue([]);
    db.physicalNote.findMany.mockResolvedValue([]);
    health.getHealthGrounds.mockResolvedValue([asthma]);
    health.getHealthCheckins.mockResolvedValue([]);
  });

  it('travels apart from the question installed apps know', async () => {
    const status = await postSessionStatus('me', 'a1', 'fr', NOW);
    expect(status?.checkIn).toBeNull();
    expect(status?.health).toMatchObject({
      key: 'asthma',
      question: 'Ton souffle ?',
      answered: null,
    });
  });

  it('is stored, then calls for a lighter week when it is a sign to act on', async () => {
    health.getHealthCheckins.mockResolvedValue([
      { groundKey: 'asthma', activityId: 'a1', answer: 'wheezing', updatedAt: NOW },
    ]);
    const status = await recordPostSessionAnswer(
      'me',
      { activityId: 'a1', kind: 'health', groundKey: 'asthma', answer: 'wheezing' },
      'fr',
      NOW,
    );
    expect(health.saveHealthCheckin).toHaveBeenCalledWith('me', {
      activityId: 'a1',
      groundKey: 'asthma',
      answer: 'wheezing',
    });
    expect(status.adaptFocus).toMatch(/Ton souffle \? Sifflant.*Allège/);
    expect(status.health?.advice).toMatch(/médecin/);
  });

  it('refuses an answer to a condition the athlete did not declare, or an unknown word', async () => {
    const answer = (groundKey: string, word: string) =>
      recordPostSessionAnswer(
        'me',
        { activityId: 'a1', kind: 'health', groundKey, answer: word },
        'fr',
        NOW,
      );
    await expect(answer('diabetes', 'hypo')).rejects.toMatchObject({ status: 404 });
    await expect(answer('asthma', 'blue')).rejects.toMatchObject({ status: 400 });
    expect(health.saveHealthCheckin).not.toHaveBeenCalled();
  });
});
