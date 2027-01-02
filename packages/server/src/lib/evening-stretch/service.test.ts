import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  plannedSession: { findMany: vi.fn() },
  activity: { findMany: vi.fn() },
  dailyHealth: { findMany: vi.fn() },
  athleteProfile: { findUnique: vi.fn(), update: vi.fn() },
  eveningStretch: { findMany: vi.fn(), upsert: vi.fn() },
}));
const queries = vi.hoisted(() => ({ getTrainingZoneNotes: vi.fn() }));
vi.mock('@sharpit/db/client', () => ({ prisma: db }));
vi.mock('@sharpit/server/lib/queries', () => queries);
vi.mock('@sharpit/server/lib/locale/locale-context', () => ({ currentLocale: () => 'fr' }));
vi.mock('@sharpit/server/lib/athlete-time-zone', async (original) => ({
  ...(await original<object>()),
  athleteTimeZone: vi.fn(async () => 'Europe/Paris'),
}));

const { changeEvening, loadEvenings, mondayOf, saveEveningSettings } = await import('./service');

const NOW = new Date('2027-01-06T10:00:00Z');
const day = (id: string) => new Date(`${id}T00:00:00Z`);
const planned = (id: string, type: string, intensity: string, over = {}) => ({
  date: day(id),
  type,
  intensity,
  durationMin: 50,
  startTime: '18:00',
  completed: false,
  activityId: null,
  ...over,
});

describe('evening stretches service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.athleteProfile.findUnique.mockResolvedValue({
      practicedSports: { version: 1, sports: ['run', 'stretching'] },
      eveningStretches: null,
      sleepBedtimeTargetMin: null,
    });
    db.plannedSession.findMany.mockResolvedValue([]);
    db.activity.findMany.mockResolvedValue([]);
    db.dailyHealth.findMany.mockResolvedValue([]);
    db.eveningStretch.findMany.mockResolvedValue([]);
    queries.getTrainingZoneNotes.mockResolvedValue([]);
  });

  it('starts for who stretches, and keeps the day it began', async () => {
    db.plannedSession.findMany.mockResolvedValue([planned('2027-01-07', 'RUN', 'THRESHOLD')]);
    const week = await loadEvenings('a1', undefined, NOW);
    expect(week.evenings).toMatchObject([{ dayId: '2027-01-07', reason: 'après ton seuil' }]);
    const [{ data }] = db.athleteProfile.update.mock.calls[0]!;
    expect(data.eveningStretches).toMatchObject({ since: '2027-01-06', perWeek: 2 });
  });

  it('writes nothing for who never asked', async () => {
    db.athleteProfile.findUnique.mockResolvedValue({
      practicedSports: { version: 1, sports: ['run'] },
      eveningStretches: null,
      sleepBedtimeTargetMin: null,
    });
    db.plannedSession.findMany.mockResolvedValue([planned('2027-01-07', 'RUN', 'THRESHOLD')]);
    const week = await loadEvenings('a1', undefined, NOW);
    expect(week).toMatchObject({ evenings: [], settings: { isOn: false } });
    expect(db.athleteProfile.update).not.toHaveBeenCalled();
  });

  it('follows the bedtime, past midnight included, and a run nobody planned', async () => {
    db.dailyHealth.findMany.mockResolvedValue(
      [23 * 60, 15, 23 * 60 + 15].map((sleepBedtimeMin) => ({ sleepBedtimeMin })),
    );
    db.activity.findMany.mockResolvedValue([
      { id: 'r', date: new Date('2027-01-06T18:00:00Z'), type: 'RUN', duration: 3600 },
    ]);
    const week = await loadEvenings('a1', undefined, NOW);
    expect(week.evenings).toMatchObject([{ dayId: '2027-01-06', startMin: 22 * 60 }]);
  });

  it('spares a place that hurt at the last reading', async () => {
    db.plannedSession.findMany.mockResolvedValue([planned('2027-01-07', 'RUN', 'THRESHOLD')]);
    const zone = {
      category: 'PAIN',
      status: 'MONITORING',
      title: 'Nerf sciatique',
      bodyPart: 'Ischio',
      side: 'LEFT',
      affectsTraining: true,
      resolvedAt: null,
      checkins: [],
    };
    const keys = async (severity: number) => {
      queries.getTrainingZoneNotes.mockResolvedValue([{ ...zone, severity }]);
      const week = await loadEvenings('a1', undefined, NOW);
      return week.evenings[0]!.moves.map(({ key }) => key);
    };
    expect(await keys(0)).toContain('seated-hamstring-stretch');
    expect(await keys(2)).not.toContain('seated-hamstring-stretch');
  });

  it('keeps a word of the athlete, and hears a « non » to fewer', async () => {
    await changeEvening('a1', '2027-01-08', { status: 'REMOVED' }, NOW);
    expect(db.eveningStretch.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { status: 'REMOVED' } }),
    );
    db.athleteProfile.update.mockClear();
    await saveEveningSettings('a1', { keepsCount: true }, NOW);
    const [{ data }] = db.athleteProfile.update.mock.calls[0]!;
    expect(data.eveningStretches).toMatchObject({ fewerAskedOn: '2027-01-06', perWeek: 2 });
  });

  it('knows a week by its Monday', () => {
    expect(mondayOf('2027-01-10')).toBe('2027-01-04');
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
  });
});
