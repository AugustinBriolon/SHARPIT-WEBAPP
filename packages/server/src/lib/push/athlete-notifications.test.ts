import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.fn();
const findMany = vi.fn();
const findFirst = vi.fn();
const count = vi.fn();
const keyCount = vi.fn().mockResolvedValue(0);
const set = vi.fn();
const del = vi.fn().mockResolvedValue(1);
const rpush = vi.fn().mockResolvedValue(1);
const expire = vi.fn().mockResolvedValue(1);
const sendPushToAthlete = vi.fn().mockResolvedValue({ sent: 1, failed: 0, deactivated: 0 });

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    athleteProfile: { findUnique },
    plannedSession: { findMany, findFirst, count: keyCount },
    activity: { count },
  },
}));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: { set, del, rpush, expire } }));
vi.mock('@sharpit/server/lib/athlete-time-zone', async (original) => ({
  ...(await original<typeof import('@sharpit/server/lib/athlete-time-zone')>()),
  athleteTimeZone: vi.fn().mockResolvedValue('Europe/Paris'),
}));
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

const getThresholdApplyPreview = vi.fn();
vi.mock('@sharpit/server/lib/threshold/threshold-service', () => ({ getThresholdApplyPreview }));

vi.mock('@sharpit/server/lib/presentation/v1/day-scores', () => ({
  loadV1DayScores: vi.fn().mockResolvedValue(null),
}));

/** Midday in Paris: outside quiet hours. */
const DAYTIME = new Date('2026-10-01T10:00:00Z');
/** 23:00 in Paris: inside quiet hours. */
const NIGHT = new Date('2026-10-01T21:00:00Z');
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(DAYTIME);

const {
  activityPath,
  CATCH_UP_PATH,
  notifyMissedSessions,
  notifySessionsDone,
  notifySourcesToReconnect,
  notifyTargetStrainReached,
  notifyThresholdProposal,
  notifyWeeklyReviewReady,
  reconnectAlert,
  reconnectableSources,
  SOURCES_PATH,
  targetStrainAlert,
  THRESHOLDS_PATH,
  thresholdProposalAlert,
  WEEKLY_REVIEW_PATH,
  weeklyReviewAlert,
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

  it('tells what stopped and how to fix it', () => {
    expect(reconnectAlert(['Garmin']).body).toBe(
      'Je ne reçois plus tes données. Reconnecte-le pour que je continue à te suivre.',
    );
    expect(reconnectAlert(['Garmin', 'Strava'], 'en').body).toBe(
      'I’m no longer getting your data. Reconnect them so I can keep following you.',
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
    expect(sendPushToAthlete.mock.calls[0][1].aps.alert).toEqual({
      title: '📊 Ton bilan de la semaine est prêt',
      body: '3 séances sur 5 faites. Ce qui a marché, ce qui a coincé, et la suite.',
    });
  });

  it('words the weekly review with the week’s count when a plan held it', () => {
    expect(weeklyReviewAlert(null).body).toBe('Ce qui a marché, ce qui a coincé, et la suite.');
    expect(weeklyReviewAlert({ done: 1, planned: 3 }, 'en')).toEqual({
      title: '📊 Your weekly review is ready',
      body: '1 of 3 sessions done. What worked, what didn’t, and what’s next.',
    });
  });

  it('holds a push during quiet hours instead of waking the athlete', async () => {
    vi.setSystemTime(NIGHT);
    try {
      await notifySourcesToReconnect('a1', ['Garmin']);
    } finally {
      vi.setSystemTime(DAYTIME);
    }
    expect(sendPushToAthlete).not.toHaveBeenCalled();
    expect(rpush).toHaveBeenCalledWith(
      'push:deferred:a1',
      expect.objectContaining({ url: SOURCES_PATH }),
    );
    // Held is not lost: the claim stays.
    expect(del).not.toHaveBeenCalled();
  });

  it('frees the claim when no device received the push, so the next sync tries again', async () => {
    sendPushToAthlete.mockResolvedValueOnce({ sent: 0, failed: 1, deactivated: 0 });
    await notifySourcesToReconnect('a1', ['Garmin']);
    expect(del).toHaveBeenCalledWith('push:reconnect:a1:Garmin');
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
          title: '✅ Séance dans la boîte · 92 % du plan',
          body: '3 sur 5 cette semaine. Demain : ton vélo endurance.',
        },
        sound: 'default',
        'thread-id': 'session-done',
        category: 'SESSION_DONE',
      },
      url: activityPath('act-s1'),
    });
  });

  it('carries the day’s target reached by the same sync, so it is one push', async () => {
    findMany.mockResolvedValue([linked('s1', '2026-10-01')]);
    const reached = {
      stress: null,
      energyBank: null,
      targetBand: {
        algorithmVersion: 'target-strain-v1',
        low: 6,
        high: 11,
        status: 'within' as const,
      },
      strainPerformance: null,
    };
    vi.mocked(loadV1DayScores).mockResolvedValueOnce(reached);
    await notifySessionsDone('a1', ['s1'], '2026-10-01');
    expect(sendPushToAthlete.mock.calls[0][1].aps.alert.body).toBe(
      'Cible d’effort du jour atteinte. Demain : ton vélo endurance.',
    );
    expect(set).toHaveBeenCalledWith(
      'push:target-strain:a1:2026-10-01',
      1,
      expect.objectContaining({ nx: true }),
    );
    // The target's own push then finds its day claimed.
    set.mockResolvedValue(null);
    sendPushToAthlete.mockClear();
    vi.mocked(loadV1DayScores).mockResolvedValueOnce(reached);
    await notifyTargetStrainReached('a1', '2026-10-01');
    expect(sendPushToAthlete).not.toHaveBeenCalled();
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
          title: '✅ Séance dans la boîte · 92 % du plan',
          subtitle: 'Et « Genou droit » après ton vélo endurance ?',
          body: '3 sur 5 cette semaine. Demain : ton vélo endurance.',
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
          alert: {
            title: '🎯 Cible du jour atteinte',
            body: 'Ton effort est dans ta cible (6–11). Le reste de la journée peut rester calme.',
          },
        }),
      }),
    );
  });

  it('says a target passed, in either language', () => {
    expect(targetStrainAlert({ status: 'above', low: 6, high: 11 }).body).toBe(
      'Ton effort dépasse ta cible (6–11). Garde la soirée calme.',
    );
    expect(targetStrainAlert({ status: 'within', low: 6, high: 11 }, 'en').title).toBe(
      '🎯 Today’s target reached',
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

describe('notifyThresholdProposal', () => {
  const ftpUp = {
    field: 'ftpW',
    label: 'FTP vélo',
    from: '170 W',
    to: '185 W',
    direction: 'up',
  } as const;
  const paceDown = {
    field: 'runThresholdPaceSecPerKm',
    label: 'Allure seuil',
    from: '4:56/km',
    to: '5:05/km',
    direction: 'down',
  } as const;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    findUnique.mockResolvedValue(profile());
    set.mockResolvedValue('OK');
    sendPushToAthlete.mockResolvedValue({ sent: 1, failed: 0, deactivated: 0 });
  });

  it('names the proposal and opens the thresholds page', async () => {
    getThresholdApplyPreview.mockResolvedValue({ changes: [ftpUp] });

    await notifyThresholdProposal('a1');

    expect(sendPushToAthlete).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({
        url: THRESHOLDS_PATH,
        aps: expect.objectContaining({
          alert: expect.objectContaining({ title: '📈 FTP vélo : 170 W → 185 W' }),
        }),
      }),
    );
  });

  it('says the same proposal once: an unanswered one is not repeated at every sync', async () => {
    getThresholdApplyPreview.mockResolvedValue({ changes: [ftpUp] });
    set.mockResolvedValue(null);

    await notifyThresholdProposal('a1');

    expect(set).toHaveBeenCalledWith('push:threshold:a1:ftpW:up', 1, expect.anything());
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('stays silent with nothing to propose', async () => {
    getThresholdApplyPreview.mockResolvedValue({ changes: [] });

    await notifyThresholdProposal('a1');

    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('leaves a slower pace to the page: comfortable runs do not show a loss', async () => {
    getThresholdApplyPreview.mockResolvedValue({ changes: [paceDown] });

    await notifyThresholdProposal('a1');

    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('does not compute anything for an athlete who switched it off', async () => {
    findUnique.mockResolvedValue(profile({ version: 1, thresholdProposal: false }));

    await notifyThresholdProposal('a1');

    expect(getThresholdApplyPreview).not.toHaveBeenCalled();
  });

  it('names each reference when several moved, in the athlete’s language', () => {
    const paceUp = { ...paceDown, from: '5:05/km', to: '4:56/km', direction: 'up' } as const;
    expect(thresholdProposalAlert([ftpUp, paceUp], 'en')).toEqual({
      title: '📈 Thresholds to update',
      body: 'Bike FTP : 170 W → 185 W · Threshold pace : 5:05/km → 4:56/km',
    });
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
