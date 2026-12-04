import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findStream, getStoredRecords, getAthleteProfile } = vi.hoisted(() => ({
  findStream: vi.fn(),
  getStoredRecords: vi.fn(),
  getAthleteProfile: vi.fn(),
}));

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    activityStream: { findFirst: findStream },
    swimMetrics: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock('@sharpit/server/lib/queries', () => ({
  getAthleteProfile,
  upsertAthleteProfile: vi.fn(),
  createThresholdSnapshot: vi.fn(),
}));
vi.mock('@sharpit/server/lib/training/records/records', () => ({
  getStoredRecords,
  resample1Hz: (_time: number[], values: number[]) => values,
}));

import { getThresholdApplyPreview } from './threshold-service';

const HOUR = 3600;

/** One hour-long ride at `watts`, recorded yesterday at `heartRate`. */
function rideAt(watts: number, heartRate: number) {
  getStoredRecords.mockResolvedValue({
    prs: { run: [], bike: [], swim: [] },
    powerCurve: [],
    runBests: [],
    runEfforts: [],
    bikeEfforts: [
      {
        seconds: HOUR,
        watts,
        date: new Date(Date.now() - 86400000).toISOString(),
        activityId: 'a',
      },
    ],
    streamsAnalyzed: 1,
    totalActivities: 1,
    generatedAt: null,
  });
  findStream.mockResolvedValue({
    data: {
      time: Array.from({ length: HOUR }, (_, second) => second),
      watts: Array.from({ length: HOUR }, () => watts),
      heartrate: Array.from({ length: HOUR }, () => heartRate),
    },
  });
}

describe('getThresholdApplyPreview', () => {
  beforeEach(() => {
    getAthleteProfile.mockResolvedValue({
      ftpW: 207,
      maxHr: 194,
      runThresholdPaceSecPerKm: null,
      swimCssSecPer100m: null,
    });
  });

  it('keeps the FTP when the best recent ride was comfortable', async () => {
    rideAt(175, 133);
    const preview = await getThresholdApplyPreview('athlete');
    expect(preview.changes).toEqual([]);
    expect(preview.estimates.ftpW).toBe(207);
  });

  it('lowers the FTP by a bounded step when that ride was near maximal', async () => {
    rideAt(175, 170);
    const preview = await getThresholdApplyPreview('athlete');
    expect(preview.changes).toMatchObject([{ field: 'ftpW', direction: 'down', to: '196 W' }]);
  });
});
