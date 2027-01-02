import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));

const { buildReviewWeek, usualWeeklyLoad } = await import('./review-week');

const at = (day: string, time = '12:00') => new Date(`${day}T${time}:00.000Z`);
const night = (day: string, sleepMinutes: number | null, sleepBedtimeMin = 0) =>
  ({ date: at(day, '00:00'), sleepMinutes, sleepBedtimeMin, sleepWakeMin: 440 }) as never;
/** One session each Monday from 12 October 2026, the athlete's own weeks. */
const WEEKS = [149, 101, 146, 43, 184, 106, 102, 239, 123, 226];
const loads = WEEKS.map((load, index) => ({
  date: new Date(at('2026-10-12').getTime() + index * 7 * 86_400_000),
  load,
})).concat([
  { date: at('2026-12-24'), load: 50 },
  { date: at('2026-12-25'), load: 64 },
]);
const session = (id: string, type: string, when: Date, minutes: number, weight: number) => ({
  id,
  type,
  title: null,
  date: when,
  minutes,
  weight,
});
const planned = (over: object) => ({
  activityId: 'a',
  type: 'RUN',
  title: 'Course · Endurance',
  date: at('2026-12-24', '00:00'),
  completed: true,
  isKey: false,
  analysis: null,
  ...over,
});
const build = (over: object = {}) =>
  buildReviewWeek({
    weekStart: '2026-12-21',
    lastWeek: '2026-12-21',
    loads,
    sessions: [
      session('ball', 'OTHER', at('2026-12-25', '12:15'), 30, 30),
      session('run', 'RUN', at('2026-12-25', '11:13'), 26, 34),
      session('first', 'RUN', at('2026-12-24', '08:34'), 44, 44),
    ],
    nights: [night('2026-12-25', 350), night('2026-12-26', 494), night('2026-12-28', 487)],
    planned: [],
    ...over,
  });

describe('usualWeeklyLoad', () => {
  it('is the median of the eight weeks before, which one large week does not move', () => {
    expect(usualWeeklyLoad(loads, '2026-12-21')).toBe(135);
  });

  it('says nothing on fewer than four weeks', () => {
    expect(usualWeeklyLoad(loads, '2026-11-02')).toBeNull();
  });
});

describe('buildReviewWeek', () => {
  it('sets beside each day the night that followed it, the Sunday one too', () => {
    const slept = build().days.map((day) => day.sleptMin);
    expect(slept).toEqual([null, null, null, 350, 494, null, 487]);
    expect(build().sleptMin).toBe(444);
  });

  it("shares a day's load between its sessions, in the order of the day", () => {
    const friday = build().days.at(4)!;
    expect(friday.load).toBe(64);
    expect(friday.sessions.map(({ activityId, load }) => [activityId, load])).toEqual([
      ['run', 34],
      ['ball', 30],
    ]);
    expect(build().load).toBe(114);
    expect(build().minutes).toBe(100);
  });

  it('draws at most eleven weeks, none before the first session', () => {
    const { weeks } = build();
    expect(weeks).toHaveLength(11);
    expect(weeks.at(-1)).toEqual({ weekStart: '2026-12-21', load: 114, sleptMin: 444 });
    expect(build({ lastWeek: '2026-10-26' }).weeks.map((week) => week.weekStart)).toEqual([
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
    ]);
  });

  it('keeps its Mondays across the change of hour', () => {
    expect(
      build({ weekStart: '2026-10-19' })
        .days.map((day) => day.trainingDayId)
        .at(-1),
    ).toBe('2026-10-25');
  });

  it('tells the best kept session and the one furthest from its plan, in the order of the week', () => {
    const { highlights } = build({
      planned: [
        planned({
          activityId: 'good',
          date: at('2026-12-22', '00:00'),
          analysis: { verdict: 'AS_PLANNED', complianceScore: 100 },
        }),
        planned({
          activityId: 'off',
          analysis: { verdict: 'HARDER', complianceScore: 60, scoreTags: ['PACING'] },
        }),
        planned({
          activityId: 'near',
          date: at('2026-12-26', '00:00'),
          analysis: { verdict: 'SHORTER', complianceScore: 90 },
        }),
        planned({
          activityId: 'missed',
          completed: false,
          analysis: { verdict: 'HARDER', complianceScore: 10 },
        }),
      ],
    });
    expect(highlights.map((one) => one.kind === 'session' && [one.activityId, one.tone])).toEqual([
      ['good', 'good'],
      ['off', 'off'],
    ]);
  });

  it('speaks of the bedtimes when they hold together, and only on enough nights', () => {
    const nights = ['22', '23', '24', '25', '26'].map((day, index) =>
      night(`2026-12-${day}`, 440, index * 4),
    );
    expect(build({ nights }).highlights).toEqual([
      expect.objectContaining({ kind: 'bedtime', nights: 5 }),
    ]);
    expect(build({ nights: nights.slice(0, 3) }).highlights).toEqual([]);
  });

  it('holds on an athlete with nothing read', () => {
    const empty = build({ loads: [], sessions: [], nights: [] });
    expect(empty).toMatchObject({
      load: 0,
      usualLoad: null,
      sleptMin: null,
      weeks: [],
      highlights: [],
    });
  });
});
