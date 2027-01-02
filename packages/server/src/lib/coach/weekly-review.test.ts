import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));

const { formatWeeklyVolumeLine, summarizeWeekActivities } = await import('./weekly-review');

const monday = new Date('2026-11-23T00:00:00');

describe('summarizeWeekActivities', () => {
  const activities = [
    { date: '2026-11-22T18:01:00', type: 'STRENGTH', duration: 2280, source: 'apple-health' },
    { date: '2026-11-23T13:49:00', type: 'BIKE', duration: 4530, source: 'strava' },
    { date: '2026-11-24T18:10:00', type: 'SWIM', duration: 1475, source: 'garmin' },
    { date: '2026-11-28T10:11:00', type: 'STRENGTH', duration: 3120, source: 'sharpit' },
    { date: '2026-11-30T00:00:00', type: 'RUN', duration: 1800, source: 'garmin' },
  ];

  it('counts every session of the week for the athlete, the Strava-only one included', () => {
    const week = summarizeWeekActivities(activities, monday);
    expect(week.all.sessionsDone).toBe(3);
    expect(week.all.totalDurationMin).toBe(152);
    expect(week.all.byType.find((t) => t.type === 'Vélo')).toEqual({
      type: 'Vélo',
      count: 1,
      durationMin: 76,
    });
  });

  it('leaves the Strava-only session out of what the model reads, and says how many (ADR-126)', () => {
    const week = summarizeWeekActivities(activities, monday);
    expect(week.model.sessionsDone).toBe(2);
    expect(week.model.byType.some((t) => t.type === 'Vélo')).toBe(false);
    expect(week.unreadByModel).toBe(1);
  });

  it('ends the week before the next Monday', () => {
    const week = summarizeWeekActivities(activities, monday);
    expect(week.all.byType.some((t) => t.type === 'Course')).toBe(false);
  });
});

describe('formatWeeklyVolumeLine', () => {
  const week = { sessionsDone: 3, totalDurationMin: 100, totalLoad: 114, prevTotalLoad: 226 };

  it('reads the load against the usual week, not the one before (ADR-266)', () => {
    const line = formatWeeklyVolumeLine({ ...week, usualLoad: 135 } as never);
    expect(line).toContain('-16% vs semaine habituelle 135');
    expect(line).not.toContain('226');
  });

  it('compares with nothing while nothing is usual', () => {
    expect(formatWeeklyVolumeLine({ ...week, usualLoad: null } as never)).not.toContain('%');
  });
});
