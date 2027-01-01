import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

const getDayScores = vi.hoisted(() => vi.fn());
vi.mock('@sharpit/server/infrastructure/athlete-state/snapshot-repository', () => ({
  getDayScores,
}));

import {
  countDaysInSpan,
  dayIdsInPeriods,
  loadJournalAnalysisSeries,
} from '@sharpit/server/lib/journal/journal-habit-analysis-load';
import type { JournalAnalysisDay } from '@sharpit/app/lib/journal/journal-habit-analysis';

function day(trainingDayId: string): JournalAnalysisDay {
  return { trainingDayId, factors: {}, sleepMinutes: null, recoveryScore: null, bodyBattery: null };
}

describe('countDaysInSpan', () => {
  it('counts calendar days between the first and last signalled day', () => {
    expect(countDaysInSpan([day('2026-08-01'), day('2026-08-03'), day('2026-08-10')])).toBe(10);
  });

  it('is zero with no signal and one for a single day', () => {
    expect(countDaysInSpan([])).toBe(0);
    expect(countDaysInSpan([day('2026-08-01')])).toBe(1);
  });
});

describe('dayIdsInPeriods', () => {
  it('lists every day of a trip, both ends included', () => {
    const ids = dayIdsInPeriods([
      { start: new Date('2026-10-30T00:00:00Z'), end: new Date('2026-11-01T00:00:00Z') },
    ]);
    expect([...ids]).toEqual(['2026-10-30', '2026-10-31', '2026-11-01']);
  });

  it('drops a period that runs backwards or that lasts for months', () => {
    expect(
      dayIdsInPeriods([
        { start: new Date('2026-11-02T00:00:00Z'), end: new Date('2026-11-01T00:00:00Z') },
        { start: new Date('2026-01-01T00:00:00Z'), end: new Date('2026-11-01T00:00:00Z') },
      ]).size,
    ).toBe(0);
  });
});

describe('loadJournalAnalysisSeries', () => {
  const journal = (trainingDayId: string) => ({
    trainingDayId,
    factors: { mobility: 'yes' },
    moodLabel: null,
    hydrationMl: null,
    caffeineMg: null,
    caffeineMinute: null,
    drivingMinutes: null,
    updatedAt: new Date('2026-10-22T08:00:00Z'),
  });
  const health = (day: string, recoveryScore: number | null) => ({
    date: new Date(`${day}T00:00:00Z`),
    sleepMinutes: 440,
    sleepBedtimeMin: null,
    recoveryScore,
    bodyBattery: null,
  });
  const prisma = {
    athleteDayJournal: {
      findMany: async () => [journal('2026-10-20'), journal('2026-10-21')],
    },
    dailyHealth: {
      findMany: async () => [health('2026-10-20', 58), health('2026-10-21', null)],
    },
  } as unknown as PrismaClient;

  it('reads SharpIt recovery past the day Garmin stopped sending its own, never both', async () => {
    getDayScores.mockResolvedValue([
      { date: '2026-10-20', readiness: 46, strain: null },
      { date: '2026-10-21', readiness: 51, strain: null },
    ]);
    const { noted } = await loadJournalAnalysisSeries(prisma, 'a');
    expect(noted.map((day) => day.recoveryScore)).toEqual([46, 51]);
  });

  it('keeps the watch for an athlete SharpIt never read', async () => {
    getDayScores.mockResolvedValue([{ date: '2026-10-20', readiness: null, strain: 4 }]);
    const { noted } = await loadJournalAnalysisSeries(prisma, 'a');
    expect(noted.map((day) => day.recoveryScore)).toEqual([58, null]);
  });

  it('reads the morning after a day noted, even with nothing noted on it', async () => {
    getDayScores.mockResolvedValue([
      { date: '2026-10-19', readiness: 40, strain: null },
      { date: '2026-10-22', readiness: 72, strain: null },
      { date: '2026-10-23', readiness: 80, strain: null },
    ]);
    const { noted, mornings } = await loadJournalAnalysisSeries(prisma, 'a');
    expect(noted).toHaveLength(2);
    expect(mornings.map((day) => day.trainingDayId)).toEqual([
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
    ]);
    expect(mornings[2]).toMatchObject({ factors: {}, recoveryScore: 72 });
  });
});
