import { describe, expect, it } from 'vitest';
import {
  bedtimeFromMidnight,
  nightHeart,
  readSleep,
  usualRange,
  type SleepReadingInput,
  type SleepReadingNight,
} from './sleep-reading';

const DAY = '2026-12-31';
const dayBefore = (count: number) =>
  new Date(Date.parse(`${DAY}T00:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);

function night(over: Partial<SleepReadingNight> = {}): SleepReadingNight {
  return {
    sleepMinutes: 450,
    sleepDeepMin: 90,
    sleepRemMin: 60,
    sleepAwakeMin: 15,
    sleepBedtimeMin: 30,
    sleepWakeMin: 500,
    hrv: 70,
    restingHr: 48,
    ...over,
  };
}

/** Ninety nights, every third one to bed before midnight and an hour longer, a small wave on top. */
function input(over: Partial<SleepReadingInput> = {}): SleepReadingInput {
  const nights = new Map(
    Array.from({ length: 91 }, (_, index) => {
      const early = index % 3 === 0;
      return [
        dayBefore(index),
        night({
          sleepBedtimeMin: early ? 1410 : 45,
          sleepMinutes: (early ? 490 : 425) + ((index * 7) % 13),
        }),
      ] as const;
    }),
  );
  return {
    dayId: DAY,
    targetMin: 480,
    nights,
    sessions: new Map(),
    mobility: new Map(),
    excludedDayIds: new Set(),
    heart: { evening: [], morning: [] },
    ...over,
  };
}
const measure = (read: ReturnType<typeof readSleep>, key: string) =>
  read.measures.find((entry) => entry.key === key);

describe('usualRange', () => {
  it('holds the middle eight nights in ten', () => {
    expect(usualRange(Array.from({ length: 101 }, (_, index) => index))).toEqual({
      low: 10,
      high: 90,
    });
  });

  it('calls nothing usual under two weeks', () => {
    expect(usualRange([...Array<number>(13).fill(5), null])).toBeNull();
  });
});

describe('readSleep', () => {
  it('gives a month of each measure, ending on the day, holes kept', () => {
    const nights = new Map(input().nights);
    nights.delete(dayBefore(2));
    nights.set(DAY, night({ sleepAwakeMin: 55 }));
    const awake = measure(readSleep(input({ nights })), 'awake')!;
    expect(awake.values).toHaveLength(31);
    expect(awake.values.slice(-3)).toEqual([null, 15, 55]);
    expect(awake.usual).toEqual({ low: 15, high: 15 });
  });

  it('puts an evening bedtime under zero, so midnight is no jump', () => {
    expect(measure(readSleep(input()), 'bedtime')!.values.slice(-2)).toEqual([45, -30]);
    expect(bedtimeFromMidnight(0)).toBe(0);
  });

  it('adds the debt up over the fourteen nights before each day', () => {
    const nights = new Map([...input().nights.keys()].map((day) => [day, night()]));
    const debt = measure(readSleep(input({ nights })), 'debt')!;
    expect(debt.values.at(-1)).toBe(14 * 30);
    expect(debt.usual).toEqual({ low: 0, high: 90 });
  });

  it('leaves out a measure the watch never gave', () => {
    const nights = new Map([...input().nights].map(([day, one]) => [day, { ...one, hrv: null }]));
    expect(measure(readSleep(input({ nights })), 'hrv')).toBeUndefined();
  });

  it('is sure of an early bedtime that gives an hour, and counts its nights', () => {
    const [first] = readSleep(input()).weights;
    expect(first).toMatchObject({ key: 'beforeMidnight', isSure: true });
    expect(first!.minutes).toBeGreaterThan(50);
    expect(first!.nights).toBeGreaterThan(25);
  });

  it('reads a session against the night after it, never the one before', () => {
    const long = new Set([10, 20, 30, 40, 50, 60, 70]);
    const nights = new Map(
      Array.from({ length: 92 }, (_, index) => [
        dayBefore(index),
        night({ sleepMinutes: long.has(index) ? 540 : 440 }),
      ]),
    );
    const sessions = new Map(
      [...long].map((index) => [
        dayBefore(index + 1),
        [{ sport: 'STRENGTH', minutes: 45, startMinute: 600 }],
      ]),
    );
    const strength = readSleep(input({ nights, sessions })).weights.find(
      ({ key }) => key === 'strength',
    );
    expect(strength).toMatchObject({ minutes: 100, nights: 7 });
  });

  it('says nothing of what happened fewer than four times', () => {
    const sessions = new Map([[dayBefore(5), [{ sport: 'RUN', minutes: 40, startMinute: 1100 }]]]);
    const keys = readSleep(input({ sessions })).weights.map(({ key }) => key);
    expect(keys).toEqual(['beforeMidnight']);
  });
});

describe('nightHeart', () => {
  const evening = Array.from({ length: 144 }, (_, slot) => 100 + (slot % 50));
  const morning = Array.from({ length: 144 }, (_, slot) => 50 + (slot % 10));

  it('joins the evening to the morning across midnight', () => {
    expect(nightHeart({ evening, morning }, 1430, 20)).toEqual([evening[143], 50, 51]);
  });

  it('starts in the morning when bed came after midnight', () => {
    expect(nightHeart({ evening, morning }, 20, 40)).toEqual([52, 53]);
  });

  it('keeps holes, and gives up when most of the night was not read', () => {
    const holed = [0, 60, 61, 0, ...Array<number>(140).fill(0)];
    expect(nightHeart({ evening: [], morning: holed }, 0, 40)).toEqual([null, 60, 61, null]);
    expect(nightHeart({ evening: [], morning: holed }, 0, 60)).toBeNull();
    expect(nightHeart({ evening, morning }, null, 40)).toBeNull();
  });
});
