import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AthleteSnapshot } from '@sharpit/app/athlete-state/snapshot';

const UNTIL = '2026-12-31';
const dayBefore = (count: number) =>
  new Date(Date.parse(`${UNTIL}T00:00:00Z`) - count * 86_400_000);
const id = (date: Date) => date.toISOString().slice(0, 10);

const part = (score: number, status: string) => ({ score, status, available: true });
const contribution = (score: number) => ({ available: true, load: 20, score, confidence: 0.5 });
/** As the database keeps one, its figures moving with the day. */
function snapshot(trainingDayId: string, readiness: number, strainScore: number) {
  return {
    trainingDayId,
    readiness,
    recovery: {
      signals: {
        illnessRisk: 'LOW',
        sleepAdequacy: 'ADEQUATE',
        autonomicBalance: 'SUPPRESSED',
        overreachingRisk: 'LOW',
        loadStressContext: 'UNDERTRAINED',
        dissonanceDetected: false,
        subjectiveWellness: 'HIGH',
      },
      decision: { verdict: 'PARTIALLY_RECOVERED', rationale: [], recommendedIntensity: 'EASY' },
      confidence: 0.8,
      dimensions: {
        sleep: part(80, 'ADEQUATE'),
        autonomic: part(60, 'BALANCED'),
        subjective: part(80, 'HIGH'),
        loadContext: part(90, 'BALANCED'),
      },
      readinessScore: readiness,
      recommendation: { type: 'EASY', confidence: 0.8, keyEvidence: [] },
      dataCompleteness: 'FULL',
      readinessCategory: 'REDUCED',
      primaryLimitingFactor: null,
      estimatedTimeToFullRecovery: 1,
    },
    fatigue: {
      signals: { isAccumulating: false, functionalOverreachingRisk: 'LOW' },
      decision: { verdict: 'MAINTAIN', rationale: [], trainingCapacity: 'FULL' },
      confidence: 0.7,
      dimensions: {
        load: part(50, ''),
        metabolic: part(10, ''),
        cumulative: part(10, ''),
        neuromuscular: part(40, ''),
        psychological: part(20, ''),
      },
      fatigueType: 'MIXED',
      fatigueLevel: 'FUNCTIONAL_LOW',
      recommendation: { type: 'MAINTAIN', confidence: 0.7, keyEvidence: [] },
      dataCompleteness: 'FULL',
      trainingCapacity: 'FULL',
      dominantDimension: 'LOAD',
      estimatedTimeToFresh: 1,
      primaryLimitingFactor: null,
      consecutiveAccumulationDays: 0,
      performanceImpairmentEstimate: 0,
    },
    dailyStrain: {
      available: true,
      strainScore,
      dailyTss: 40,
      trace: { movementSignals: {}, cardiovascularSignals: {} },
      contributions: {
        training: contribution(6),
        cardiovascular: contribution(2),
        movement: contribution(3),
      },
    },
  } as unknown as AthleteSnapshot;
}

const getAthleteSnapshotsInSpan = vi.fn();
vi.mock('@sharpit/server/infrastructure/athlete-state/snapshot-repository', () => ({
  getAthleteSnapshotsInSpan,
}));
const getHealthEntries = vi.fn();
vi.mock('@sharpit/server/lib/queries', () => ({ getHealthEntries }));
const loadAthleteLoad = vi.fn();
vi.mock('@sharpit/server/lib/training/pmc/pmc-server', () => ({
  loadAthleteLoad,
  loadDailyTrainingStressEntries: vi.fn(),
}));
const getOrBuildAthleteSnapshot = vi.fn();
vi.mock('@sharpit/server/lib/athlete-state/snapshot-service', () => ({
  getOrBuildAthleteSnapshot,
}));
const prisma = {
  dayHeart: { findMany: vi.fn() },
  activity: { findMany: vi.fn() },
  athleteProfile: { findUnique: vi.fn() },
};
vi.mock('@sharpit/db/client', () => ({ prisma }));

const load = async (until = UNTIL, today = UNTIL) =>
  (await import('./body-days')).loadBodyDays('athlete-1', until, today);

describe('loadBodyDays', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAthleteSnapshotsInSpan.mockResolvedValue(
      Array.from({ length: 31 }, (_, index) =>
        snapshot(id(dayBefore(index)), 50 + index, 5 + (index % 6)),
      ).filter((_, index) => index !== 4),
    );
    getHealthEntries.mockResolvedValue(
      Array.from({ length: 123 }, (_, index) => ({
        date: dayBefore(index - 1),
        hrv: 60 + (index % 20),
        restingHr: 46 + (index % 5),
        sleepMinutes: 420 + (index % 60),
        stress: 25 + (index % 10),
        totalSteps: 5000 + index * 10,
        sleepBedtimeMin: 1410,
        sleepWakeMin: 450,
      })),
    );
    loadAthleteLoad.mockResolvedValue({
      points: Array.from({ length: 90 }, (_, index) => ({
        date: id(dayBefore(89 - index)),
        ctl: index,
        atl: index + 1,
        tsb: -1,
      })),
      daily: Array.from({ length: 90 }, (_, index) => ({
        date: new Date(dayBefore(89 - index).getTime() + 43_200_000),
        load: index === 89 ? 500 : 30,
      })),
    });
    prisma.dayHeart.findMany.mockResolvedValue([
      { date: dayBefore(0), bpm: Array(144).fill(60), battery: [0, 20, ...Array(142).fill(30)] },
      { date: dayBefore(1), bpm: Array(144).fill(60), battery: [] },
    ]);
    prisma.activity.findMany.mockResolvedValue([
      {
        id: 'a',
        type: 'RUN',
        title: 'Footing',
        date: new Date('2026-12-30T18:05:00Z'),
        duration: 2700,
      },
    ]);
    prisma.athleteProfile.findUnique.mockResolvedValue({ maxHr: 190 });
  });

  it('gives a month out of one read, and builds no snapshot', async () => {
    const days = await load();
    expect(days.map((day) => day.trainingDayId).slice(0, 1)).toEqual(['2026-12-01']);
    expect(days).toHaveLength(31);
    for (const read of [
      getAthleteSnapshotsInSpan,
      getHealthEntries,
      loadAthleteLoad,
      prisma.dayHeart.findMany,
      prisma.activity.findMany,
    ]) {
      expect(read).toHaveBeenCalledTimes(1);
    }
    expect(getOrBuildAthleteSnapshot).not.toHaveBeenCalled();
  });

  it('gives each day its own scores, and a day never read none', async () => {
    const days = await load();
    expect(days.at(-1)!.recovery!.readinessScore).toBe(50);
    expect(days.at(-3)!.recovery!.readinessScore).toBe(52);
    expect(days.at(-3)!.effort!.strain.score).toBe(7);
    expect(days.at(-3)!.effort!.targetBand).toMatchObject({ status: expect.any(String) });
    expect(days.at(-5)).toMatchObject({ recovery: null, effort: null });
  });

  it('never looks past the day: its load and its fitness end on it', async () => {
    const before = (await load()).at(-2)!.effort!;
    expect(before.load.daily).toBe(40);
    expect(before.pmc.at(-1)).toMatchObject({ date: '2026-12-30', ctl: 88 });
    // Today's 500 would have shown in the week of the day before.
    expect(before.load.weekly).toBe(210);
  });

  it("keeps the watch's battery, and works it out for a day it sent none", async () => {
    const days = await load();
    expect(days.at(-1)!.heart).toMatchObject({ batterySource: 'garmin' });
    expect(days.at(-1)!.heart.battery.slice(0, 2)).toEqual([null, 20]);
    expect(days.at(-2)!.heart.batterySource).toBe('sharpit');
    expect(days.at(-3)!.heart).toEqual({ bpm: [], battery: [], batterySource: null });
  });

  it('loses one day to a snapshot it cannot read, never the month', async () => {
    const kept = await getAthleteSnapshotsInSpan();
    kept[2] = { trainingDayId: kept[2].trainingDayId, recovery: {}, fatigue: {} };
    getAthleteSnapshotsInSpan.mockResolvedValue(kept);
    const days = await load();
    expect(days.at(-3)).toMatchObject({ recovery: null, effort: null });
    expect(days.at(-2)!.recovery!.readinessScore).toBe(51);
  });

  it("puts a session on its day, at the athlete's own hour", async () => {
    const days = await load();
    expect(days.at(-2)!.sessions).toEqual([
      { id: 'a', sport: 'RUN', title: 'Footing', startMin: 1085, minutes: 45 },
    ]);
    expect(days.at(-1)!.sessions).toEqual([]);
  });
});
