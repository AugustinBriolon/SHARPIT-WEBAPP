import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  athleteProfile: { findUnique: vi.fn() },
  athleteThresholdSnapshot: { findMany: vi.fn() },
  plannedSession: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  },
  activityStream: { findFirst: vi.fn() },
}));
const queries = vi.hoisted(() => ({
  upsertAthleteProfile: vi.fn(),
  createThresholdSnapshot: vi.fn(),
}));
const placement = vi.hoisted(() => ({ proposeThresholdTest: vi.fn() }));
vi.mock('./threshold-test-placement', () => placement);
vi.mock('@sharpit/db/client', () => ({ prisma: db }));
vi.mock('@sharpit/server/lib/queries', () => queries);

const {
  ThresholdTestError,
  applyThresholdTestResult,
  loadThresholdTestStatus,
  scheduleThresholdTest,
} = await import('./threshold-test-service');

const NOW = new Date('2026-11-30T10:00:00.000Z');

/** A 40-minute ride: 10 min easy, 20 min at 260 W, 10 min easy — one sample a second. */
function rideStream() {
  const watts = [...Array(600).fill(140), ...Array(1200).fill(260), ...Array(600).fill(120)];
  return { data: { time: watts.map((_, i) => i), watts } };
}

describe('loadThresholdTestStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.athleteProfile.findUnique.mockResolvedValue({
      practicedSports: { version: 1, sports: ['triathlon'] },
      ftpW: 230,
      lthr: 165,
      runThresholdPaceSecPerKm: 270,
      swimCssSecPer100m: null,
    });
    db.athleteThresholdSnapshot.findMany.mockResolvedValue([
      {
        source: 'estimated',
        ftpW: 230,
        lthr: null,
        runThresholdPaceSecPerKm: 270,
        swimCssSecPer100m: null,
        createdAt: new Date('2026-11-01'),
      },
    ]);
    db.plannedSession.findMany.mockResolvedValue([]);
  });

  it('owes a test for every estimated or missing threshold of a triathlete', async () => {
    const status = await loadThresholdTestStatus('a1', NOW);
    expect(status.due.map((due) => due.testId)).toEqual([
      'bike-ftp-20',
      'run-threshold-30',
      'swim-css',
    ]);
    expect(status.scheduled).toEqual([]);
  });

  it('lists a planned test and owes none for its sport', async () => {
    db.plannedSession.findMany.mockResolvedValue([
      {
        id: 's1',
        date: new Date('2026-12-02'),
        thresholdTest: 'bike-ftp-20',
        activityId: null,
        completed: false,
      },
    ]);
    const status = await loadThresholdTestStatus('a1', NOW);
    expect(status.scheduled).toEqual([
      { sessionId: 's1', testId: 'bike-ftp-20', date: '2026-12-02' },
    ]);
    expect(status.due.map((due) => due.sport)).not.toContain('BIKE');
  });

  it('offers a done test’s result until it is applied', async () => {
    db.plannedSession.findMany.mockResolvedValue([
      {
        id: 's1',
        date: new Date('2026-11-28'),
        thresholdTest: 'bike-ftp-20',
        activityId: 'act-1',
        completed: true,
      },
    ]);
    db.activityStream.findFirst.mockResolvedValue(rideStream());
    const status = await loadThresholdTestStatus('a1', NOW);
    expect(status.results).toEqual([
      {
        sessionId: 's1',
        testId: 'bike-ftp-20',
        date: '2026-11-28',
        measured: { ftpW: 247 },
        current: { ftpW: 230 },
        needsSwimTimes: false,
      },
    ]);

    db.athleteThresholdSnapshot.findMany.mockResolvedValue([
      {
        source: 'test',
        ftpW: 247,
        lthr: null,
        runThresholdPaceSecPerKm: null,
        swimCssSecPer100m: null,
        createdAt: new Date('2026-11-29'),
      },
    ]);
    expect((await loadThresholdTestStatus('a1', NOW)).results).toEqual([]);
  });
});

describe('scheduleThresholdTest', () => {
  it('puts the fixed protocol in the plan, marked as a test', async () => {
    db.plannedSession.create.mockResolvedValue({ id: 's1', date: new Date('2026-12-02') });
    await scheduleThresholdTest('a1', 'run-threshold-30', '2026-12-02');
    const [[{ data }]] = db.plannedSession.create.mock.calls;
    expect(data).toMatchObject({
      athleteId: 'a1',
      type: 'RUN',
      title: 'Test seuil · 30 min',
      intensity: 'THRESHOLD',
      isKey: true,
      thresholdTest: 'run-threshold-30',
      durationMin: 55,
    });
    expect(data.date).toEqual(new Date('2026-12-02T00:00:00.000Z'));
    expect(data.endurancePrescription).toBeTruthy();
  });
});

describe('applyThresholdTestResult', () => {
  beforeEach(() => vi.clearAllMocks());

  it('writes the bike result to the profile and keeps it as a test snapshot', async () => {
    db.plannedSession.findFirst.mockResolvedValue({
      thresholdTest: 'bike-ftp-20',
      activityId: 'act-1',
    });
    db.activityStream.findFirst.mockResolvedValue(rideStream());
    expect(await applyThresholdTestResult('a1', 's1')).toEqual({ ftpW: 247 });
    expect(queries.upsertAthleteProfile).toHaveBeenCalledWith('a1', { ftpW: 247 });
    expect(queries.createThresholdSnapshot).toHaveBeenCalledWith('a1', {
      source: 'test',
      ftpW: 247,
    });
  });

  it('reads a swim test from its two times, and refuses times that make no sense', async () => {
    db.plannedSession.findFirst.mockResolvedValue({ thresholdTest: 'swim-css', activityId: null });
    expect(
      await applyThresholdTestResult('a1', 's1', { seconds400: 360, seconds200: 168 }),
    ).toEqual({
      swimCssSecPer100m: 96,
    });
    await expect(
      applyThresholdTestResult('a1', 's1', { seconds400: 168, seconds200: 360 }),
    ).rejects.toEqual(new ThresholdTestError('invalid_times'));
  });

  it('says when the recording cannot tell, and when the session is not a test', async () => {
    db.plannedSession.findFirst.mockResolvedValue({
      thresholdTest: 'bike-ftp-20',
      activityId: 'act-1',
    });
    db.activityStream.findFirst.mockResolvedValue(null);
    await expect(applyThresholdTestResult('a1', 's1')).rejects.toEqual(
      new ThresholdTestError('no_result'),
    );
    db.plannedSession.findFirst.mockResolvedValue(null);
    await expect(applyThresholdTestResult('a1', 'x')).rejects.toEqual(
      new ThresholdTestError('not_found'),
    );
    expect(queries.upsertAthleteProfile).not.toHaveBeenCalled();
  });
});

describe('the proposal (ADR-237)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.athleteProfile.findUnique.mockResolvedValue({
      practicedSports: { version: 1, sports: ['triathlon'] },
      ftpW: 230,
      lthr: null,
      runThresholdPaceSecPerKm: null,
      swimCssSecPer100m: null,
    });
    db.athleteThresholdSnapshot.findMany.mockResolvedValue([]);
    db.plannedSession.findMany.mockResolvedValue([]);
  });

  it('asks for the threshold not known at all first, and names the test', async () => {
    const replaces = { sessionId: 's9', title: 'Seuil' };
    placement.proposeThresholdTest.mockResolvedValue({
      sport: 'RUN',
      reason: 'missing',
      date: '2026-12-03',
      replaces,
    });
    const status = await loadThresholdTestStatus('a1', NOW);
    expect(placement.proposeThresholdTest.mock.calls[0][1]).toEqual([
      { sport: 'RUN', reason: 'missing' },
      { sport: 'SWIM', reason: 'missing' },
      { sport: 'BIKE', reason: 'estimated' },
    ]);
    expect(status.proposal).toMatchObject({ testId: 'run-threshold-30', replaces });
  });

  it('still answers when the plan cannot be read', async () => {
    placement.proposeThresholdTest.mockRejectedValue(new Error('down'));
    const status = await loadThresholdTestStatus('a1', NOW);
    expect(status.proposal).toBeNull();
    expect(status.due).toHaveLength(3);
  });

  it('turns the planned session into the test, on its own day', async () => {
    db.plannedSession.updateMany.mockResolvedValue({ count: 1 });
    await scheduleThresholdTest('a1', 'bike-ftp-20', '2026-12-03', 's9');
    const [[{ where, data }]] = db.plannedSession.updateMany.mock.calls;
    expect(where).toMatchObject({
      id: 's9',
      athleteId: 'a1',
      type: 'BIKE',
      completed: false,
      thresholdTest: null,
    });
    expect(data).toMatchObject({ thresholdTest: 'bike-ftp-20', isKey: true });
    expect(db.plannedSession.create).not.toHaveBeenCalled();
  });

  it('writes nothing over a session that changed since', async () => {
    db.plannedSession.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      scheduleThresholdTest('a1', 'bike-ftp-20', '2026-12-03', 's9'),
    ).rejects.toBeInstanceOf(ThresholdTestError);
  });
});
