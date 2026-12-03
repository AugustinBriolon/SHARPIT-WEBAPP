import { beforeEach, describe, expect, it, vi } from 'vitest';

const isProAthlete = vi.fn();
const athleteHasAiProcessingConsent = vi.fn();
const plannedSessionFindFirst = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    plannedSession: { findFirst: (...args: unknown[]) => plannedSessionFindFirst(...args) },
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
  resolveNotificationPrefs: vi.fn(),
}));
vi.mock('@sharpit/server/lib/push/athlete-push', () => ({ sendPushToAthlete: vi.fn() }));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: null }));
vi.mock('@sharpit/server/lib/locale/locale-context', () => ({
  inAthleteLocale: (_id: string, run: () => unknown) => run(),
  currentLocale: () => 'fr',
}));

const { PLAN_HORIZON_COPY, runPlanHorizonFor } = await import('./plan-horizon');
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
