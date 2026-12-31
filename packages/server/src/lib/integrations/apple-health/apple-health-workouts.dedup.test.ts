import { describe, expect, it, vi } from 'vitest';
import { resolveSourcePrefs, setOrderForClass } from '@sharpit/app/lib/integrations/source-prefs';

const db = vi.hoisted(() => ({
  googleAccount: { findUnique: vi.fn() },
  observation: { deleteMany: vi.fn() },
  activity: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
}));
const ingest = vi.hoisted(() => vi.fn());
vi.mock('@sharpit/db/client', () => ({
  prisma: Object.assign(db, {
    $executeRaw: async () => 1,
    $transaction: (run: (tx: typeof db) => unknown) => run(db),
  }),
}));
vi.mock('@sharpit/server/lib/engines/observation-engine', () => ({
  observationEngine: { ingest },
}));
vi.mock('@sharpit/server/lib/streams/streams', () => ({ persistStream: vi.fn() }));

const PREFS = resolveSourcePrefs(null, ['garmin', 'apple-health']);

const { importAppleHealthWorkouts, appleHealthWorkoutSchema } =
  await import('./apple-health-workouts');

function mockFillSnapshot(row: Record<string, unknown>) {
  // External-id lookups (findFirst, ADR-194) find nothing; the fill snapshot reads the row.
  db.activity.findFirst.mockResolvedValue(null);
  db.activity.findUnique.mockResolvedValue(row);
}

describe('importAppleHealthWorkouts · a session Garmin already brought', () => {
  it('enriches the Garmin row instead of creating a duplicate bike', async () => {
    db.googleAccount.findUnique.mockResolvedValue({ timeZone: 'Europe/Paris' });
    db.activity.update.mockResolvedValue({});
    // Garmin's bike leg of the brick: 12:23:34 Paris wall clock, 4 815 s.
    db.activity.findMany.mockResolvedValue([
      {
        id: 'garmin-bike',
        type: 'BIKE',
        date: new Date('2026-09-30T12:23:34.000Z'),
        duration: 4_815,
        garminId: '24553201218',
        stravaId: null,
        appleHealthId: null,
        source: 'garmin',
        rpe: null,
        feeling: null,
        runMetrics: null,
        bikeMetrics: { distanceM: 32_100 },
        swimMetrics: null,
        hikeMetrics: null,
      },
    ]);
    mockFillSnapshot({
      id: 'garmin-bike',
      title: 'Bike',
      duration: 4_815,
      load: null,
      rpe: null,
      feeling: null,
      notes: null,
      runMetrics: null,
      bikeMetrics: { distanceM: 32_100 },
      swimMetrics: null,
      hikeMetrics: null,
      stream: { activityId: 'garmin-bike', available: true },
    });
    const bike = appleHealthWorkoutSchema.parse({
      id: 'HK-1',
      type: 'BIKE',
      title: 'Vélo',
      start: '2026-09-30T10:23:34Z',
      durationSec: 4_816,
    });

    const result = await importAppleHealthWorkouts('athlete-1', [bike], PREFS);

    expect(result).toEqual({
      imported: 0,
      enriched: 1,
      skipped: 0,
      activityIds: ['garmin-bike'],
    });
    expect(db.activity.create).not.toHaveBeenCalled();
  });

  it('enriches when Apple elapsed diverges from Garmin moving but distance matches', async () => {
    db.googleAccount.findUnique.mockResolvedValue({ timeZone: 'Europe/Paris' });
    db.activity.create.mockClear();
    db.activity.update.mockResolvedValue({});
    db.activity.findMany.mockResolvedValue([
      {
        id: 'garmin-run',
        type: 'RUN',
        date: new Date('2026-10-06T18:00:00.000Z'),
        duration: 2_400,
        garminId: '99',
        stravaId: null,
        appleHealthId: null,
        source: 'garmin',
        rpe: null,
        feeling: null,
        runMetrics: { distanceM: 8_000 },
        bikeMetrics: null,
        swimMetrics: null,
        hikeMetrics: null,
      },
    ]);
    mockFillSnapshot({
      id: 'garmin-run',
      title: 'Run',
      duration: 2_400,
      load: null,
      rpe: null,
      feeling: null,
      notes: null,
      runMetrics: { distanceM: 8_000, avgHr: null },
      bikeMetrics: null,
      swimMetrics: null,
      hikeMetrics: null,
      stream: null,
    });
    const run = appleHealthWorkoutSchema.parse({
      id: 'HK-2',
      type: 'RUN',
      title: 'Course',
      start: '2026-10-06T16:00:30Z',
      durationSec: 2_820,
      distanceM: 8_015,
      avgHr: 152,
    });

    const result = await importAppleHealthWorkouts('athlete-1', [run], PREFS);

    expect(result).toEqual({
      imported: 0,
      enriched: 1,
      skipped: 0,
      activityIds: ['garmin-run'],
    });
    expect(db.activity.create).not.toHaveBeenCalled();
    expect(db.activity.update).toHaveBeenCalled();
  });

  it('takes the session over when the athlete ranks Apple Health first', async () => {
    const garmin = {
      id: 'garmin-run',
      type: 'RUN',
      date: new Date('2026-10-06T18:00:00.000Z'),
      duration: 2_400,
      garminId: '99',
      stravaId: null,
      appleHealthId: null,
      source: 'garmin',
      title: 'Mon footing',
      load: null,
      rpe: null,
      feeling: null,
      notes: null,
      mergedIntoId: null,
      runMetrics: { distanceM: 8_000, avgHr: 140 },
      bikeMetrics: null,
      swimMetrics: null,
      hikeMetrics: null,
      stream: null,
    };
    db.googleAccount.findUnique.mockResolvedValue({ timeZone: 'Europe/Paris' });
    db.activity.findMany.mockResolvedValue([garmin]);
    db.activity.update.mockClear();
    db.observation.deleteMany.mockClear();
    mockFillSnapshot(garmin);
    const run = appleHealthWorkoutSchema.parse({
      id: 'HK-3',
      type: 'RUN',
      title: 'Course',
      start: '2026-10-06T16:00:00Z',
      durationSec: 2_430,
      distanceM: 8_050,
      avgHr: 152,
    });

    await importAppleHealthWorkouts(
      'athlete-1',
      [run],
      setOrderForClass(PREFS, 'activities', ['apple-health', 'garmin']),
    );

    const [[{ data }]] = db.activity.update.mock.calls;
    expect(data).toMatchObject({ appleHealthId: 'HK-3', duration: 2_430 });
    expect(data).not.toHaveProperty('title');
    expect(data.runMetrics.upsert.update).toMatchObject({ distanceM: 8_050, avgHr: 152 });
    // One session, one load: Garmin's no longer counts beside it.
    expect(db.observation.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: expect.arrayContaining([{ source: 'GARMIN', externalId: '99' }]),
      }),
    });
    expect(ingest).toHaveBeenCalled();
  });
});
