import { beforeEach, describe, expect, it, vi } from 'vitest';

const inbox = {
  create: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  update: vi.fn(),
  deleteMany: vi.fn(),
};
const processActivityFiles = vi.fn();
const sync = {
  forgetGarminUser: vi.fn(),
  getGarminAccountByUserId: vi.fn(),
  updateGarminPermissions: vi.fn(),
  writeGarminHealthDay: vi.fn(),
};
const writeGarminDayHeart = vi.fn();
const writeGarminDayBattery = vi.fn();
const ingestGarminActivities = vi.fn();
const onProviderSyncCompleted = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    garminPushInbox: inbox,
    activity: { findFirst: vi.fn() },
    athleteProfile: { update: vi.fn() },
  },
}));
vi.mock('@sharpit/server/lib/integrations/garmin/garmin-sync', () => sync);
vi.mock('@sharpit/server/lib/integrations/garmin/garmin-activity-sync', () => ({
  ingestGarminActivities,
}));
vi.mock('@sharpit/server/lib/athlete-state/orchestrator', () => ({ onProviderSyncCompleted }));
vi.mock('@sharpit/server/lib/body/day-heart', () => ({
  writeGarminDayHeart,
  writeGarminDayBattery,
}));
vi.mock('@sharpit/server/lib/streams/streams', () => ({ persistStream: vi.fn() }));
vi.mock('@sharpit/server/lib/integrations/garmin/garmin-activity-files', () => ({
  processActivityFiles,
}));

beforeEach(() => {
  vi.clearAllMocks();
  writeGarminDayHeart.mockResolvedValue(undefined);
  writeGarminDayBattery.mockResolvedValue(undefined);
  inbox.create.mockImplementation(({ data }) => Promise.resolve({ id: `row-${data.summaryType}` }));
  inbox.findMany.mockResolvedValue([]);
});

describe('receiveGarminPush', () => {
  it('keeps one row per handled summary list and ignores the rest', async () => {
    const { receiveGarminPush } = await import('./garmin-push');
    const ids = await receiveGarminPush({
      dailies: [{ userId: 'u1' }],
      epochs: [{ userId: 'u1' }],
      activityFiles: [{ userId: 'u1' }],
      sleeps: [],
    });
    expect(ids).toEqual(['row-dailies', 'row-activityFiles']);
    expect(inbox.create).toHaveBeenCalledTimes(2);
  });

  it('stores nothing for a body that is not a push', async () => {
    const { receiveGarminPush } = await import('./garmin-push');
    expect(await receiveGarminPush(null)).toEqual([]);
    expect(await receiveGarminPush('nope')).toEqual([]);
  });
});

describe('processGarminPushRow', () => {
  function row(summaryType: string, payload: unknown[]) {
    inbox.findUnique.mockResolvedValue({ id: 'r', summaryType, payload, processedAt: null });
  }

  it('writes a daily for the linked athlete, then refreshes the athlete state', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue({ athleteId: 'athlete-1' });
    sync.writeGarminHealthDay.mockResolvedValue('updated');
    row('dailies', [{ userId: 'u1', calendarDate: '2026-10-24', steps: 9000 }]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(sync.writeGarminHealthDay).toHaveBeenCalledWith(
      'athlete-1',
      expect.objectContaining({ date: '2026-10-24', totalSteps: 9000 }),
    );
    expect(onProviderSyncCompleted).toHaveBeenCalledWith('athlete-1', [
      expect.objectContaining({ provider: 'garmin', observationCount: 1 }),
    ]);
    expect(inbox.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { processedAt: expect.any(Date) } }),
    );
  });

  it('leaves the athlete state alone when a re-pushed day changes nothing', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue({ athleteId: 'athlete-1' });
    sync.writeGarminHealthDay.mockResolvedValue('unchanged');
    row('dailies', [{ userId: 'u1', calendarDate: '2026-10-24', steps: 9000 }]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(onProviderSyncCompleted).not.toHaveBeenCalled();
  });

  it('keeps the heart of the day, and the day itself when that fails', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue({ athleteId: 'athlete-1' });
    sync.writeGarminHealthDay.mockResolvedValue('unchanged');
    writeGarminDayHeart.mockRejectedValue(new Error('down'));
    const samples = { '15': 54 };
    row('dailies', [
      { userId: 'u1', calendarDate: '2026-12-24', steps: 1, timeOffsetHeartRateSamples: samples },
    ]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(writeGarminDayHeart).toHaveBeenCalledWith('athlete-1', '2026-12-24', samples);
    expect(inbox.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { processedAt: expect.any(Date) } }),
    );
  });

  it('keeps the Body Battery and its curve without waking the athlete state', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue({ athleteId: 'athlete-1' });
    sync.writeGarminHealthDay.mockResolvedValue('updated');
    writeGarminDayBattery.mockRejectedValue(new Error('down'));
    const values = { '0': 55, '180': 56 };
    row('stressDetails', [
      { userId: 'u1', calendarDate: '2026-12-29', timeOffsetBodyBatteryValues: values },
    ]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(writeGarminDayBattery).toHaveBeenCalledWith('athlete-1', '2026-12-29', values);
    expect(sync.writeGarminHealthDay).toHaveBeenCalledWith(
      'athlete-1',
      expect.objectContaining({ bodyBattery: 56 }),
    );
    expect(onProviderSyncCompleted).not.toHaveBeenCalled();
  });

  it('drops data for a Garmin user no athlete is linked to', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue(null);
    row('dailies', [{ userId: 'stranger', calendarDate: '2026-10-24', steps: 1 }]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(sync.writeGarminHealthDay).not.toHaveBeenCalled();
  });

  it('forgets a user who removed SharpIt from Garmin Connect', async () => {
    row('deregistrations', [{ userId: 'u1' }]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(sync.forgetGarminUser).toHaveBeenCalledWith('u1');
  });

  it('imports the legs of a pushed session, never the multisport parent', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue({ athleteId: 'athlete-1' });
    ingestGarminActivities.mockResolvedValue({
      imported: 1,
      updated: 0,
      merged: 0,
      skipped: 0,
      changedActivityIds: ['a1'],
      changedTypes: [],
    });
    row('activities', [
      {
        userId: 'u1',
        activityId: 1,
        activityType: 'MULTI_SPORT',
        isParent: true,
        startTimeInSeconds: 1,
      },
      { userId: 'u1', activityId: 2, activityType: 'CYCLING', startTimeInSeconds: 1 },
    ]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    const [[, activities]] = ingestGarminActivities.mock.calls;
    expect(activities.map((a: { activityId: number }) => a.activityId)).toEqual([2]);
  });

  it('reads a FIT that arrived before its session once the session lands', async () => {
    sync.getGarminAccountByUserId.mockResolvedValue({ athleteId: 'athlete-1' });
    ingestGarminActivities.mockResolvedValue({
      imported: 1,
      updated: 0,
      merged: 0,
      skipped: 0,
      changedActivityIds: ['a1'],
      changedTypes: [],
    });
    const file = { userId: 'u1', activityId: 7, fileType: 'FIT', callbackURL: 'https://x' };
    inbox.findUnique.mockImplementation(({ where }) =>
      Promise.resolve(
        where.id === 'file'
          ? { id: 'file', summaryType: 'activityFiles', payload: [file], processedAt: null }
          : {
              id: 'r',
              summaryType: 'activities',
              payload: [
                {
                  userId: 'u1',
                  activityId: 7,
                  activityType: 'LAP_SWIMMING',
                  startTimeInSeconds: 1,
                },
              ],
              processedAt: null,
            },
      ),
    );
    inbox.findMany.mockResolvedValue([{ id: 'file' }]);
    const { processGarminPushRow } = await import('./garmin-push');

    await processGarminPushRow('r');

    expect(inbox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ summaryType: 'activityFiles' }) }),
    );
    expect(processActivityFiles).toHaveBeenCalledWith('athlete-1', [file]);
  });

  it('counts a failed attempt and rethrows, so the cron replays the row', async () => {
    sync.getGarminAccountByUserId.mockRejectedValue(new Error('db down'));
    row('dailies', [{ userId: 'u1', calendarDate: '2026-10-24', steps: 1 }]);
    const { processGarminPushRow } = await import('./garmin-push');

    await expect(processGarminPushRow('r')).rejects.toThrow('db down');
    expect(inbox.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ attempts: { increment: 1 } }) }),
    );
  });
});

describe('purgeProcessedGarminPushes', () => {
  it('deletes only pushes processed more than a week ago', async () => {
    inbox.deleteMany.mockResolvedValue({ count: 3 });
    const { purgeProcessedGarminPushes } = await import('./garmin-push');

    const purged = await purgeProcessedGarminPushes(new Date('2026-11-10T00:00:00Z'));

    expect(purged).toBe(3);
    expect(inbox.deleteMany).toHaveBeenCalledWith({
      where: { processedAt: { not: null, lt: new Date('2026-11-03T00:00:00Z') } },
    });
  });
});
