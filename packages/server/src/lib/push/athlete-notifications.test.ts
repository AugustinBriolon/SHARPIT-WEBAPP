import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.fn();
const findMany = vi.fn();
const findFirst = vi.fn();
const count = vi.fn();
const keyCount = vi.fn().mockResolvedValue(0);
const set = vi.fn();
const sendPushToAthlete = vi.fn().mockResolvedValue({ sent: 1, failed: 0, deactivated: 0 });

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    athleteProfile: { findUnique },
    plannedSession: { findMany, findFirst, count: keyCount },
    activity: { count },
  },
}));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: { set } }));
vi.mock('@sharpit/server/lib/push/athlete-push', () => ({ sendPushToAthlete }));
const loadWeekProgress = vi.fn().mockResolvedValue({ done: 3, planned: 5 });
vi.mock('@sharpit/server/lib/planned-session/adherence/plan-adherence-service', () => ({
  loadWeekProgress,
}));

const postToCoachInbox = vi.fn().mockResolvedValue('posted');
vi.mock('@sharpit/server/lib/coach/coach-inbox', () => ({ postToCoachInbox }));
const postSessionCheckInFor = vi.fn().mockResolvedValue(null);
vi.mock('@sharpit/server/lib/post-session/post-session-check-in-service', () => ({
  postSessionCheckInFor,
}));

vi.mock('@sharpit/server/lib/presentation/v1/day-scores', () => ({
  loadV1DayScores: vi.fn(),
}));

const {
  activityPath,
  CATCH_UP_PATH,
  notifyMissedSessions,
  notifySessionsDone,
  notifySourcesToReconnect,
  notifyTargetStrainReached,
  notifyWeeklyReviewReady,
  reconnectAlert,
  reconnectableSources,
  SOURCES_PATH,
  WEEKLY_REVIEW_PATH,
} = await import('./athlete-notifications');
const { loadV1DayScores } = await import('@sharpit/server/lib/presentation/v1/day-scores');

const profile = (prefs: object | null = null) => ({ notificationPrefs: prefs, deletedAt: null });

describe('athlete notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    findUnique.mockResolvedValue(profile());
    set.mockResolvedValue('OK');
  });

  it('names a source once, Garmin’s two syncs as one Garmin', () => {
    expect(reconnectableSources(['Garmin', 'Garmin activities', 'Strava'])).toEqual([
      'Garmin',
      'Strava',
    ]);
    expect(reconnectAlert(['Garmin']).title).toBe('Garmin s’est déconnecté');
    expect(reconnectAlert(['Garmin', 'Strava', 'Withings']).title).toBe(
      'Garmin, Strava et Withings se sont déconnectés',
    );
  });

  it('says which sources to reconnect, and opens the sources', async () => {
    await notifySourcesToReconnect('a1', ['Garmin', 'Garmin activities']);
    expect(sendPushToAthlete).toHaveBeenCalledTimes(1);
    const [[, payload]] = sendPushToAthlete.mock.calls;
    expect(payload.aps.alert.title).toBe('Garmin s’est déconnecté');
    expect(payload.url).toBe(SOURCES_PATH);
  });

  it('does not say it again within three days', async () => {
    set.mockResolvedValue(null);
    await notifySourcesToReconnect('a1', ['Garmin']);
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('respects a switched-off preference', async () => {
    findUnique.mockResolvedValue(profile({ version: 1, syncAlerts: false, weeklyReview: false }));
    await notifySourcesToReconnect('a1', ['Garmin']);
    await notifyWeeklyReviewReady('a1', '2026-09-28');
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('announces the weekly review once a week, opening it', async () => {
    await notifyWeeklyReviewReady('a1', '2026-09-28');
    expect(set).toHaveBeenCalledWith(
      'push:weekly-review:a1:2026-09-28',
      1,
      expect.objectContaining({ nx: true }),
    );
    expect(sendPushToAthlete.mock.calls[0][1].url).toBe(WEEKLY_REVIEW_PATH);
    expect(postToCoachInbox).toHaveBeenCalledWith('a1', {
      kind: 'weekly',
      key: 'weekly:2026-09-28',
      text: expect.stringContaining('Ta semaine en revue est prête'),
      action: { label: 'Voir le bilan', url: WEEKLY_REVIEW_PATH },
    });
  });
});

describe('notifySessionsDone', () => {
  const linked = (id: string, day: string, durationMin = 50, doneSec = 46 * 60) => ({
    id,
    date: new Date(`${day}T00:00:00.000Z`),
    durationMin,
    activityId: `act-${id}`,
    activity: { duration: doneSec },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    findUnique.mockResolvedValue(profile());
    set.mockResolvedValue('OK');
    findFirst.mockResolvedValue({
      type: 'BIKE',
      intensity: 'ENDURANCE',
      date: new Date('2026-10-02T00:00:00.000Z'),
    });
  });

  it('says the session counted and what comes next, opening the activity', async () => {
    findMany.mockResolvedValue([linked('s1', '2026-10-01')]);
    await notifySessionsDone('a1', ['s1'], '2026-10-01');
    expect(sendPushToAthlete).toHaveBeenCalledWith('a1', {
      aps: {
        alert: {
          title: 'Séance dans la boîte · 92 % du plan',
          body: '3 sur 5 cette semaine. On se retrouve demain pour ton vélo endurance.',
        },
        sound: 'default',
        'thread-id': 'session-done',
        category: 'SESSION_DONE',
      },
      url: activityPath('act-s1'),
    });
  });

  it('asks the post-session question under the title, answerable from its buttons', async () => {
    findMany.mockResolvedValue([linked('s1', '2026-10-01')]);
    const checkIn = {
      kind: 'pain',
      activityId: 'act-s1',
      noteId: 'n1',
      noteTitle: 'Genou droit',
      question: 'Et « Genou droit » après ton vélo endurance ?',
    };
    postSessionCheckInFor.mockResolvedValueOnce(checkIn);
    await notifySessionsDone('a1', ['s1'], '2026-10-01');
    expect(postSessionCheckInFor).toHaveBeenCalledWith('a1', 'act-s1', 'fr');
    expect(sendPushToAthlete).toHaveBeenCalledWith('a1', {
      aps: {
        alert: {
          title: 'Séance dans la boîte · 92 % du plan',
          subtitle: 'Et « Genou droit » après ton vélo endurance ?',
          body: '3 sur 5 cette semaine. On se retrouve demain pour ton vélo endurance.',
        },
        sound: 'default',
        'thread-id': 'session-done',
        category: 'SESSION_CHECK_IN_PAIN',
      },
      url: activityPath('act-s1'),
      checkIn,
    });
  });

  it('stays quiet about a session older than yesterday — a history import', async () => {
    findMany.mockResolvedValue([linked('s1', '2026-09-20')]);
    await notifySessionsDone('a1', ['s1'], '2026-10-01');
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('says each session once', async () => {
    findMany.mockResolvedValue([linked('s1', '2026-09-30')]);
    set.mockResolvedValue(null);
    await notifySessionsDone('a1', ['s1'], '2026-10-01');
    expect(set).toHaveBeenCalledWith(
      'push:session-done:s1',
      1,
      expect.objectContaining({ nx: true }),
    );
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('respects a switched-off preference', async () => {
    findUnique.mockResolvedValue(profile({ version: 1, sessionDone: false }));
    await notifySessionsDone('a1', ['s1'], '2026-10-01');
    expect(findMany).not.toHaveBeenCalled();
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });
});

describe('notifyMissedSessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    findUnique.mockResolvedValue(profile());
    set.mockResolvedValue('OK');
    count.mockResolvedValue(0);
    findMany.mockResolvedValue([{ type: 'RUN', intensity: 'THRESHOLD', brickGroupId: null }]);
  });

  it('regrets yesterday’s session and opens the catch-up with it', async () => {
    await notifyMissedSessions('a1', '2026-10-02');
    expect(findMany.mock.calls[0][0].where.date).toEqual(new Date('2026-10-01T00:00:00.000Z'));
    expect(sendPushToAthlete).toHaveBeenCalledWith('a1', {
      aps: {
        alert: {
          title: 'Dommage pour hier',
          body: 'Ta course seuil n’a pas eu lieu. On réorganise ta semaine ensemble ?',
        },
        sound: 'default',
        'thread-id': 'missed-session',
        category: 'MISSED_SESSION',
      },
      url: CATCH_UP_PATH,
      catchUp: { label: 'Course seuil', day: '2026-10-01' },
    });
    // Kept in the coach's inbox, with the same catch-up one tap away (ADR-155).
    expect(postToCoachInbox).toHaveBeenCalledWith('a1', {
      kind: 'missed',
      key: 'missed:2026-10-01',
      text: 'Dommage pour hier. Ta course seuil n’a pas eu lieu. On réorganise ta semaine ensemble ?',
      action: {
        label: 'Rattraper ma semaine',
        url: CATCH_UP_PATH,
        catchUp: { label: 'Course seuil', day: '2026-10-01' },
      },
    });
  });

  it('stays quiet about an optional session in a week with key sessions', async () => {
    keyCount.mockResolvedValueOnce(2);
    findMany.mockResolvedValueOnce([
      { type: 'SWIM', intensity: 'ENDURANCE', brickGroupId: null, isKey: false },
    ]);
    await notifyMissedSessions('a1', '2026-10-02');
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('regrets a missed key session', async () => {
    keyCount.mockResolvedValueOnce(2);
    findMany.mockResolvedValueOnce([
      { type: 'RUN', intensity: 'THRESHOLD', brickGroupId: null, isKey: true },
    ]);
    await notifyMissedSessions('a1', '2026-10-02');
    expect(sendPushToAthlete).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when the athlete trained anyway', async () => {
    count.mockResolvedValue(1);
    await notifyMissedSessions('a1', '2026-10-02');
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('says it once a day', async () => {
    set.mockResolvedValue(null);
    await notifyMissedSessions('a1', '2026-10-02');
    expect(set).toHaveBeenCalledWith(
      'push:missed-session:a1:2026-10-01',
      1,
      expect.objectContaining({ nx: true }),
    );
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('respects a switched-off preference', async () => {
    findUnique.mockResolvedValue(profile({ version: 1, missedSession: false }));
    await notifyMissedSessions('a1', '2026-10-02');
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('notifyTargetStrainReached', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    findUnique.mockResolvedValue(profile());
    set.mockResolvedValue('OK');
    vi.mocked(loadV1DayScores).mockReset();
    sendPushToAthlete.mockResolvedValue({ sent: 1, failed: 0, deactivated: 0 });
  });

  it('pushes once when today’s strain is within the target band', async () => {
    vi.mocked(loadV1DayScores).mockResolvedValue({
      stress: null,
      energyBank: null,
      targetBand: {
        algorithmVersion: 'target-strain-v1',
        low: 6,
        high: 11,
        status: 'within',
      },
      strainPerformance: null,
    });

    await notifyTargetStrainReached('a1', '2026-10-12');

    expect(sendPushToAthlete).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({
        url: '/today',
        trainingDayId: '2026-10-12',
        aps: expect.objectContaining({
          category: 'TARGET_STRAIN',
          alert: expect.objectContaining({ title: 'Cible du jour atteinte' }),
        }),
      }),
    );
  });

  it('stays quiet while strain is still below the band', async () => {
    vi.mocked(loadV1DayScores).mockResolvedValue({
      stress: null,
      energyBank: null,
      targetBand: {
        algorithmVersion: 'target-strain-v1',
        low: 6,
        high: 11,
        status: 'below',
      },
      strainPerformance: null,
    });

    await notifyTargetStrainReached('a1', '2026-10-12');
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('respects the targetStrain opt-out', async () => {
    findUnique.mockResolvedValue(profile({ version: 1, targetStrain: false }));
    await notifyTargetStrainReached('a1', '2026-10-12');
    expect(loadV1DayScores).not.toHaveBeenCalled();
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });
});

describe('wakeAppForWidgets', () => {
  it('sends a silent push the app answers by reading today', async () => {
    const { wakeAppForWidgets } = await import('./athlete-notifications');
    sendPushToAthlete.mockClear();
    await wakeAppForWidgets('a1');
    expect(sendPushToAthlete).toHaveBeenCalledWith('a1', {
      aps: { 'content-available': 1 },
      refresh: 'today',
    });
  });
});
