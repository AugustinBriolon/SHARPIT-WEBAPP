import { beforeEach, describe, expect, it, vi } from 'vitest';
import { baseProposal, decisionState, physicalHealthData } from './test-fixtures';

const googleSync = vi.hoisted(() => ({
  getGoogleAccount: vi.fn(),
  getUpcomingBusy: vi.fn(),
}));

const prefsStore = vi.hoisted(() => ({
  loadResolvedSourcePrefs: vi.fn(),
}));

vi.mock('@sharpit/server/lib/queries/health-grounds', () => ({
  getHealthGrounds: vi.fn().mockResolvedValue([]),
  getHealthCheckins: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/server/lib/integrations/google/google-sync', () => googleSync);
vi.mock('@sharpit/server/lib/integrations/source-prefs-store', () => prefsStore);
vi.mock('@sharpit/server/lib/athlete-state/snapshot-service', () => ({
  getOrBuildAthleteSnapshot: vi.fn().mockResolvedValue({
    snapshotId: 'snap-gate',
    confidence: 0.8,
    decision: decisionState(),
    physicalHealth: physicalHealthData(),
    fatigue: { trainingCapacity: 'FULL' },
  }),
}));
vi.mock('@sharpit/server/infrastructure/athlete-state/snapshot-repository', () => ({
  getLatestAthleteSnapshot: vi.fn().mockResolvedValue(null),
}));
vi.mock('@sharpit/server/lib/training/pmc/pmc-server', () => ({
  loadDailyTrainingStressEntries: vi.fn().mockResolvedValue([]),
}));
vi.mock('@sharpit/server/lib/queries', () => ({
  getPlannedSessions: vi.fn().mockResolvedValue([]),
  getGoalById: vi.fn().mockResolvedValue(null),
  getGoals: vi.fn().mockResolvedValue([]),
  getActiveTrainingPlan: vi.fn().mockResolvedValue(null),
  getAthleteProfile: vi.fn().mockResolvedValue(null),
  getTrainingZoneNotes: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
vi.mock('@sharpit/server/lib/health/activity-status-service', () => ({
  getActivityStatusStoreDb: vi.fn().mockResolvedValue({
    status: 'sick',
    retention: { kind: 'until_date', untilDate: '2026-07-18' },
  }),
}));
vi.mock('@sharpit/server/lib/health/activity-status-days', () => ({
  getActivityStatusDaysDb: vi.fn().mockResolvedValue([]),
}));
const trips = vi.hoisted(() => ({ listRestrictionsOverlapping: vi.fn() }));
vi.mock('@sharpit/server/lib/travel-context/service', () => trips);

import { buildGateContext } from './build-context';

describe('buildGateContext busyBlocks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads busy via getUpcomingBusy when Apple calendar is enabled without Google OAuth', async () => {
    googleSync.getGoogleAccount.mockResolvedValue(null);
    prefsStore.loadResolvedSourcePrefs.mockResolvedValue({
      version: 1,
      classes: {
        calendar: { primary: 'apple-calendar', enabled: ['apple-calendar'] },
      },
    });
    const busy = [{ dayKey: '2026-07-17', start: '09:00', end: '10:00' }];
    googleSync.getUpcomingBusy.mockResolvedValue(busy);

    trips.listRestrictionsOverlapping.mockResolvedValue([{ label: 'Angers' }]);

    const { context } = await buildGateContext({
      now: new Date('2026-07-10T08:00:00.000Z'),
      athleteId: 'ath-1',
      trainingDayId: '2026-07-15',
      proposals: [baseProposal()],
    });

    expect(context.busyBlocks).toEqual(busy);
    expect(googleSync.getUpcomingBusy).toHaveBeenCalledWith('ath-1', 8);
    // A window or a status left out of here is a rule that never fires.
    expect(context.restrictions).toEqual([{ label: 'Angers' }]);
    expect(context.activityStatus).toEqual({ status: 'sick', untilDate: '2026-07-18' });
    expect(context.transitions?.[0]).toMatchObject({ kind: 'ILLNESS', from: '2026-07-19' });
  });
});

describe('restedSnapshot', () => {
  it('reads yesterday when today is low on confidence for want of a night', async () => {
    const { getLatestAthleteSnapshot } =
      await import('@sharpit/server/infrastructure/athlete-state/snapshot-repository');
    const { restedSnapshot } = await import('./build-context');
    vi.mocked(getLatestAthleteSnapshot).mockImplementation(
      async ({ trainingDayId: day }) =>
        ({
          snapshotId: day,
          decision: decisionState({ confidenceTier: day === '2026-12-19' ? 'LOW' : 'HIGH' }),
        }) as never,
    );

    expect((await restedSnapshot('a', '2026-12-19')).snapshotId).toBe('2026-12-18');
  });

  it('keeps today when yesterday is no better, or today is confident', async () => {
    const { getLatestAthleteSnapshot } =
      await import('@sharpit/server/infrastructure/athlete-state/snapshot-repository');
    const { restedSnapshot } = await import('./build-context');
    vi.mocked(getLatestAthleteSnapshot).mockImplementation(
      async ({ trainingDayId: day }) =>
        ({ snapshotId: day, decision: decisionState({ confidenceTier: 'LOW' }) }) as never,
    );
    expect((await restedSnapshot('a', '2026-12-19')).snapshotId).toBe('2026-12-19');

    vi.mocked(getLatestAthleteSnapshot).mockImplementation(
      async ({ trainingDayId: day }) => ({ snapshotId: day, decision: decisionState() }) as never,
    );
    expect((await restedSnapshot('a', '2026-12-19')).snapshotId).toBe('2026-12-19');
  });
});

describe('restedSnapshot without a stored reading', () => {
  it('builds today, and does not build a past day', async () => {
    const { getLatestAthleteSnapshot } =
      await import('@sharpit/server/infrastructure/athlete-state/snapshot-repository');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    const { restedSnapshot } = await import('./build-context');
    vi.mocked(getLatestAthleteSnapshot).mockResolvedValue(null);
    vi.mocked(getOrBuildAthleteSnapshot).mockClear();
    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'built',
      decision: decisionState({ confidenceTier: 'LOW' }),
    } as never);

    expect((await restedSnapshot('a', '2026-12-19')).snapshotId).toBe('built');
    expect(vi.mocked(getOrBuildAthleteSnapshot).mock.calls.map(([, day]) => day)).toEqual([
      '2026-12-19',
    ]);
  });
});
