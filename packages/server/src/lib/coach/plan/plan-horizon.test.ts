import { beforeEach, describe, expect, it, vi } from 'vitest';

const isProAthlete = vi.fn();
const athleteHasAiProcessingConsent = vi.fn();
const plannedSessionFindFirst = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    plannedSession: { findFirst: (...args: unknown[]) => plannedSessionFindFirst(...args) },
    athleteProfile: { findUnique: vi.fn().mockResolvedValue({ notificationPrefs: null }) },
  },
}));
vi.mock('@sharpit/server/handlers/coach/plan/handler', () => ({
  generatePlan: vi.fn(),
  prepareScheduledPlan: vi.fn(),
}));
vi.mock('@sharpit/server/handlers/coach/plan/insert/handler', () => ({
  insertGeneratedWeek: vi.fn(),
  parseGeneratedWeek: vi.fn(),
}));
vi.mock('@sharpit/server/lib/coach/plan/plan-jobs', () => ({
  createPlanJob: vi.fn(),
  getPlanJob: vi.fn(),
  updatePlanJob: vi.fn(),
}));
vi.mock('@sharpit/server/lib/health/activity-status-service', () => ({
  getActivityStatusStoreDb: vi.fn().mockResolvedValue({ status: 'active' }),
}));
vi.mock('@sharpit/server/lib/privacy/consent-store', () => ({
  athleteHasAiProcessingConsent: (...args: unknown[]) => athleteHasAiProcessingConsent(...args),
}));
vi.mock('@sharpit/server/lib/access/is-pro-athlete', () => ({
  isProAthlete: (...args: unknown[]) => isProAthlete(...args),
}));
vi.mock('@sharpit/server/lib/notifications/notification-prefs', () => ({
  resolveNotificationPrefs: vi.fn().mockReturnValue({ sessionReminder: true }),
}));
const sendPushToAthlete = vi.fn().mockResolvedValue(undefined);
vi.mock('@sharpit/server/lib/push/athlete-push', () => ({
  sendPushToAthlete: (...args: unknown[]) => sendPushToAthlete(...args),
}));
const postToCoachInbox = vi.fn();
vi.mock('@sharpit/server/lib/coach/coach-inbox', () => ({
  postToCoachInbox: (...args: unknown[]) => postToCoachInbox(...args),
}));
const getGoals = vi.fn();
vi.mock('@sharpit/server/lib/queries', () => ({
  getGoals: (...args: unknown[]) => getGoals(...args),
}));
vi.mock('@sharpit/server/lib/training/season/rebase-season-service', () => ({
  rebaseActiveSeason: vi.fn(),
}));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: null }));
vi.mock('@sharpit/server/lib/locale/locale-context', () => ({
  inAthleteLocale: (_id: string, run: () => unknown) => run(),
  currentLocale: () => 'fr',
}));

const { askForNextGoal, NEXT_GOAL_COPY, PLAN_HORIZON_COPY, runPlanHorizonFor } =
  await import('./plan-horizon');
const { weekReadyAlert } = await import('@sharpit/server/handlers/coach/plan/jobs/handler');

describe('plan horizon pushes', () => {
  it('titles the week written on its own apart from the week the athlete asked for', () => {
    expect(PLAN_HORIZON_COPY.fr.readyTitle).toBe('📅 Ta prochaine semaine est prête');
    expect(PLAN_HORIZON_COPY.fr.readyTitle).not.toBe(weekReadyAlert(5).title);
    expect(PLAN_HORIZON_COPY.en.remindTitle).toBe('📅 Your next week is waiting');
  });

  it('says how many sessions, from when, and what to do, within two lines', () => {
    const { fr } = PLAN_HORIZON_COPY;
    expect(fr.ready(5, 'lundi 8 décembre')).toBe(
      '5 séances à partir du lundi 8 décembre. Garde celles qui te vont.',
    );
    expect(fr.remind('mercredi 30 septembre')).toBe(
      'Elle commence mercredi 30 septembre. Sans réponse, je l’ajoute telle quelle demain.',
    );
    for (const body of [
      fr.ready(12, 'mercredi 30 septembre'),
      fr.remind('mercredi 30 septembre'),
      fr.applied(12),
    ]) {
      expect(body.length).toBeLessThanOrEqual(90);
    }
    expect(PLAN_HORIZON_COPY.en.applied(1)).toBe(
      'I added the session I suggested. You can still adjust it in Plan.',
    );
  });
});

describe('runPlanHorizonFor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    athleteHasAiProcessingConsent.mockResolvedValue(true);
  });

  it('skips a Free athlete: the automatic week is Pro-only (ADR-097)', async () => {
    isProAthlete.mockResolvedValue(false);

    expect(await runPlanHorizonFor('athlete-1', '2026-10-19')).toBe('skipped');
    expect(plannedSessionFindFirst).not.toHaveBeenCalled();
  });

  it('skips a Pro athlete without the AI consent', async () => {
    isProAthlete.mockResolvedValue(true);
    athleteHasAiProcessingConsent.mockResolvedValue(false);

    expect(await runPlanHorizonFor('athlete-1', '2026-10-19')).toBe('skipped');
    expect(plannedSessionFindFirst).not.toHaveBeenCalled();
  });
});

describe('askForNextGoal', () => {
  const race = {
    id: 'g1',
    kind: 'RACE',
    title: '10 km',
    achieved: true,
    priority: 'A',
    targetDate: new Date('2026-07-12T00:00:00Z'),
    discipline: 'RUN',
    formatKey: 'RUN_10K',
    runM: 10000,
    bikeM: null,
    swimM: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    sendPushToAthlete.mockResolvedValue(undefined);
    getGoals.mockResolvedValue([race]);
    isProAthlete.mockResolvedValue(true);
    postToCoachInbox.mockResolvedValue('posted');
  });

  it('asks the day the recovery is over, in the inbox and by a push', async () => {
    expect(await askForNextGoal('a', '2026-07-16')).toBe(true);
    expect(postToCoachInbox.mock.calls[0]![1]).toMatchObject({ kind: 'goal', key: 'next-goal:g1' });
    expect(sendPushToAthlete.mock.calls[0]![1]).toMatchObject({ url: '/goals' });
  });

  it('asks once, and never before', async () => {
    expect(await askForNextGoal('a', '2026-07-15')).toBe(false);
    postToCoachInbox.mockResolvedValue('duplicate');
    expect(await askForNextGoal('a', '2026-07-16')).toBe(false);
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });

  it('holds in two lines', () => {
    expect(NEXT_GOAL_COPY.fr.body.length).toBeLessThanOrEqual(90);
    expect(NEXT_GOAL_COPY.en.body.length).toBeLessThanOrEqual(90);
  });
});
