import { beforeEach, describe, expect, it, vi } from 'vitest';

const DAY = '2026-12-31';
const dayBefore = (count: number) => new Date(Date.parse(`${DAY}T00:00:00Z`) - count * 86_400_000);

/** Nights that differ, a hole among them, and a bedtime on either side of midnight. */
const rows = Array.from({ length: 140 }, (_, index) => ({
  date: dayBefore(index),
  sleepMinutes: 400 + ((index * 37) % 120),
  sleepDeepMin: 60 + (index % 50),
  sleepRemMin: 50 + (index % 40),
  sleepLightMin: 280,
  sleepAwakeMin: index % 30,
  sleepBedtimeMin: index % 3 === 0 ? 1410 : 40 + (index % 60),
  sleepWakeMin: 480 + (index % 50),
  hrv: 60 + (index % 20),
  restingHr: 45 + (index % 6),
  napMinutes: null,
})).filter((_, index) => index !== 5);

const getHealthEntries = vi.fn();
vi.mock('@sharpit/server/lib/queries', () => ({
  getHealthEntries,
  getAthleteProfile: vi.fn(),
}));
const prisma = {
  athleteProfile: { findUnique: vi.fn() },
  activity: { findMany: vi.fn() },
  athleteDayJournal: { findMany: vi.fn() },
  dayHeart: { findMany: vi.fn() },
  athleteTravelContext: { findMany: vi.fn() },
  athleteActivityStatusHistory: { findMany: vi.fn() },
};
vi.mock('@sharpit/db/client', () => ({ prisma }));

describe('loadSleepNights', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getHealthEntries.mockResolvedValue(rows);
    prisma.athleteProfile.findUnique.mockResolvedValue({
      sleepTargetMinutes: 480,
      sleepBedtimeTargetMin: null,
    });
    prisma.activity.findMany.mockResolvedValue([]);
    prisma.athleteDayJournal.findMany.mockResolvedValue([]);
    prisma.athleteTravelContext.findMany.mockResolvedValue([]);
    prisma.athleteActivityStatusHistory.findMany.mockResolvedValue([]);
    prisma.dayHeart.findMany.mockResolvedValue(
      Array.from({ length: 32 }, (_, index) => ({
        date: dayBefore(index),
        bpm: Array<number>(144).fill(50 + index),
      })),
    );
  });

  it('gives a month ending on the day, oldest first, out of one read', async () => {
    const { loadSleepNights } = await import('./sleep-reading-load');
    const nights = await loadSleepNights('athlete-1', DAY);
    expect(nights).toHaveLength(31);
    expect(nights[0]!.trainingDayId).toBe('2026-12-01');
    expect(nights.at(-1)!.trainingDayId).toBe(DAY);
    expect(getHealthEntries).toHaveBeenCalledTimes(1);
    expect(prisma.dayHeart.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.activity.findMany).toHaveBeenCalledTimes(1);
  });

  it('reads each night as it is read alone', async () => {
    const { loadSleepNights, loadSleepReading } = await import('./sleep-reading-load');
    const nights = await loadSleepNights('athlete-1', DAY);
    for (const day of ['2026-12-31', '2026-12-20', '2026-12-01']) {
      const night = nights.find(({ trainingDayId }) => trainingDayId === day)!;
      expect(night.reading).toEqual(await loadSleepReading('athlete-1', day));
    }
  });

  it('never looks past the night: its debt and history end on it', async () => {
    const { loadSleepNights } = await import('./sleep-reading-load');
    const nights = await loadSleepNights('athlete-1', DAY);
    const night = nights.find(({ trainingDayId }) => trainingDayId === '2026-12-20')!;
    expect(night.durationMin).toBe(rows.find((row) => +row.date === +dayBefore(11))!.sleepMinutes);
    expect(night.history.at(-1)).toEqual({ date: '2026-12-20', minutes: night.durationMin });
    const debt = night.reading!.measures.find(({ key }) => key === 'debt')!;
    expect(debt.values.at(-1)).toBe(night.debt14Min);
  });

  it('keeps a day without a night, said to have none', async () => {
    const { loadSleepNights } = await import('./sleep-reading-load');
    const nights = await loadSleepNights('athlete-1', DAY);
    const hole = nights.find(({ trainingDayId }) => trainingDayId === '2026-12-26')!;
    expect(hole).toMatchObject({ nightStatus: 'missing', durationMin: null });
  });
});
