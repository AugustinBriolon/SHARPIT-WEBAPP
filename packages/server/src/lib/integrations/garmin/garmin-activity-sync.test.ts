import { beforeEach, expect, it, vi } from 'vitest';
import { pushedActivityToConnect } from './garmin-push-mappers';

const mocks = vi.hoisted(() => ({
  prisma: {
    activity: { findFirst: vi.fn(), update: vi.fn() },
    observation: { findFirst: vi.fn(), update: vi.fn() },
    garminAccount: { updateMany: vi.fn() },
  },
  ingest: vi.fn(),
  refresh: vi.fn(),
  invalidateLoadWindow: vi.fn(),
}));

vi.mock('@sharpit/db/client', () => ({ prisma: mocks.prisma }));
vi.mock('@sharpit/server/lib/engines/observation-engine', () => ({
  observationEngine: { ingest: mocks.ingest },
}));
vi.mock('@sharpit/server/lib/engines/feature-engine', () => ({
  featureEngine: { refreshSessionFeaturesForExternalId: mocks.refresh },
  featureRepository: { invalidateLoadWindow: mocks.invalidateLoadWindow },
}));
vi.mock('@sharpit/server/lib/activity/multisport/unify-multisport', () => ({
  unifyMultisportAfterSync: vi.fn(),
}));
vi.mock('@sharpit/server/lib/activity/list/load-activity-fill-snapshot', () => ({
  loadActivityFillSnapshot: vi.fn().mockResolvedValue(null),
}));
vi.mock('@sharpit/server/lib/integrations/source-prefs-store', () => ({
  loadResolvedSourcePrefs: vi.fn(),
}));
vi.mock('@sharpit/app/lib/integrations/source-prefs', async (original) => ({
  ...(await original<object>()),
  isProviderEnabledForClass: () => true,
}));

const { ingestGarminActivities } = await import('./garmin-activity-sync');

/** A match pushed again by Garmin, lasting `durationInSeconds`. */
const push = (durationInSeconds: number) =>
  ingestGarminActivities('athlete', [
    pushedActivityToConnect({
      activityId: 42,
      activityType: 'SOCCER',
      startTimeInSeconds: 1_798_197_316,
      startTimeOffsetInSeconds: 3600,
      durationInSeconds,
      averageHeartRateInBeatsPerMinute: 147,
    })!,
  ]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.activity.findFirst.mockResolvedValue({ id: 'a', stravaId: null, source: 'GARMIN' });
  mocks.prisma.observation.findFirst.mockResolvedValue({
    id: 'o',
    trainingDayId: '2026-12-25',
    data: { sportType: 'OTHER', durationSec: 746, hrData: { avgBpm: 147 } },
  });
});

it('scores a session again when its duration was corrected on Connect', async () => {
  await push(1826);
  expect(mocks.prisma.observation.update).toHaveBeenCalledWith({
    where: { id: 'o' },
    data: { data: { sportType: 'OTHER', durationSec: 1826, hrData: { avgBpm: 147 } } },
  });
  expect(mocks.refresh).toHaveBeenCalledWith('athlete', '42');
  expect(mocks.invalidateLoadWindow).toHaveBeenCalledWith('athlete', '2026-12-25');
});

it('leaves the score alone when the same session is pushed again', async () => {
  await push(746);
  expect(mocks.prisma.observation.update).not.toHaveBeenCalled();
  expect(mocks.refresh).not.toHaveBeenCalled();
});

it('scores nothing for a session the Core counts under another source', async () => {
  mocks.prisma.observation.findFirst.mockResolvedValue(null);
  await push(1826);
  expect(mocks.prisma.observation.update).not.toHaveBeenCalled();
  expect(mocks.ingest).not.toHaveBeenCalled();
});
