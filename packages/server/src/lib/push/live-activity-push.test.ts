import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: null }));

const {
  isInSessionWindow,
  minuteOf,
  minutesUntilNextCheck,
  raceDayStart,
  sessionBlocks,
  sessionDayStart,
} = await import('./live-activity-push');

const now = new Date('2026-12-04T16:30:00.000Z');

describe('the session window', () => {
  it('announces a session in any run of the hour before it, never once it has started', () => {
    expect(isInSessionWindow(18 * 60 + 30, 17 * 60 + 30)).toBe(true);
    expect(isInSessionWindow(18 * 60 + 30, 17 * 60 + 15)).toBe(false);
    expect(isInSessionWindow(18 * 60 + 30, 17 * 60 + 45)).toBe(true);
    expect(isInSessionWindow(18 * 60 + 30, 18 * 60 + 30)).toBe(false);
  });

  it('reads only a clock time', () => {
    expect(minuteOf('18:30')).toBe(18 * 60 + 30);
    expect(minuteOf('7:30')).toBeNull();
    expect(minuteOf('25:00')).toBeNull();
    expect(minuteOf(null)).toBeNull();
  });
});

describe('when the cron reads the database again', () => {
  it('waits until the next session enters its hour, rechecking every half hour by day', () => {
    // 09:00, a session at 18:30: recheck at 09:30.
    expect(minutesUntilNextCheck({ minute: 9 * 60, sessionStarts: [18 * 60 + 30] })).toBe(30);
    // 17:10, a session at 18:30: its hour opens at 17:30.
    expect(minutesUntilNextCheck({ minute: 17 * 60 + 10, sessionStarts: [18 * 60 + 30] })).toBe(20);
  });

  it('sleeps through the night unless tomorrow starts early', () => {
    // 23:00, nothing tomorrow before 06:00: 7 hours.
    expect(minutesUntilNextCheck({ minute: 23 * 60, sessionStarts: [24 * 60 + 9 * 60] })).toBe(
      7 * 60,
    );
    // 23:00, tomorrow at 05:30: its hour opens at 04:30.
    expect(minutesUntilNextCheck({ minute: 23 * 60, sessionStarts: [24 * 60 + 5 * 60 + 30] })).toBe(
      5 * 60 + 30,
    );
  });

  it('ignores a session already inside its hour', () => {
    expect(minutesUntilNextCheck({ minute: 18 * 60, sessionStarts: [18 * 60 + 30] })).toBe(30);
  });
});

describe('the session profile', () => {
  it('expands repeats into work and easy steps', () => {
    const blocks = sessionBlocks({
      version: 1,
      sport: 'RUN',
      blocks: [
        {
          kind: 'step',
          step: {
            kind: 'warmup',
            duration: { type: 'time', seconds: 900 },
            target: { metric: 'none' },
          },
        },
        {
          kind: 'repeat',
          iterations: 2,
          steps: [
            {
              kind: 'interval',
              duration: { type: 'time', seconds: 600 },
              target: { metric: 'none' },
            },
            {
              kind: 'recovery',
              duration: { type: 'time', seconds: 120 },
              target: { metric: 'none' },
            },
          ],
        },
      ],
    });
    expect(blocks).toEqual([
      { work: false, seconds: 900 },
      { work: true, seconds: 600 },
      { work: false, seconds: 120 },
      { work: true, seconds: 600 },
      { work: false, seconds: 120 },
    ]);
  });

  it('draws nothing when a step has no time, rather than a guessed shape', () => {
    expect(
      sessionBlocks({
        version: 1,
        sport: 'RUN',
        blocks: [
          {
            kind: 'step',
            step: {
              kind: 'interval',
              duration: { type: 'distance', meters: 1000 },
              target: { metric: 'none' },
            },
          },
        ],
      }),
    ).toEqual([]);
    expect(sessionBlocks(null)).toEqual([]);
  });
});

describe('the push-to-start of « Séance du jour »', () => {
  it('carries the app’s attributes, Unix dates and an alert in the session reminder’s voice', () => {
    const startsAt = new Date(now.getTime() + 60 * 60_000);
    const payload = sessionDayStart(
      {
        id: 'ps1',
        type: 'RUN',
        intensity: 'THRESHOLD',
        title: null,
        durationMin: 58,
        isKey: true,
        endurancePrescription: null,
      },
      startsAt,
      now,
    );
    expect(payload.aps.event).toBe('start');
    expect(payload.aps['attributes-type']).toBe('SessionDayAttributes');
    expect(payload.aps.attributes).toMatchObject({
      sessionId: 'ps1',
      sport: 'RUN',
      detail: '58 min',
      startsAt: startsAt.getTime() / 1000,
      isKey: true,
      blocks: [],
    });
    expect(payload.aps['stale-date']).toBe(startsAt.getTime() / 1000 + 58 * 60);
    expect(payload.aps.alert?.title).toBe('🏃 Ta séance dans 60 min');
  });
});

describe('the push-to-start of « Jour de course »', () => {
  it('keeps the swim, bike and run legs of the eve’s projection and leaves the transitions out', () => {
    const endOfDay = new Date('2026-12-04T23:00:00.000Z');
    const payload = raceDayStart(
      {
        id: 'g1',
        title: 'Triathlon M',
        targetSeconds: null,
        frozenProjection: {
          finishSec: 9060.4,
          legs: [
            { kind: 'swim', sec: 1680 },
            { kind: 't1', sec: 120 },
            { kind: 'bike', sec: 4320 },
            { kind: 'run', sec: 2640 },
          ],
        },
      },
      endOfDay,
      now,
    );
    expect(payload.aps.attributes).toEqual({
      goalId: 'g1',
      title: 'Triathlon M',
      legs: [
        { sport: 'SWIM', seconds: 1680 },
        { sport: 'BIKE', seconds: 4320 },
        { sport: 'RUN', seconds: 2640 },
      ],
      finishSec: 9060,
    });
    expect(payload.aps['dismissal-date']).toBe(endOfDay.getTime() / 1000);
  });

  it('starts without a projection rather than inventing one', () => {
    const payload = raceDayStart(
      { id: 'g', title: 'Marathon', targetSeconds: 12_600, frozenProjection: null },
      now,
      now,
    );
    expect(payload.aps.attributes).toEqual({
      goalId: 'g',
      title: 'Marathon',
      legs: [],
      targetSec: 12_600,
    });
  });
});
