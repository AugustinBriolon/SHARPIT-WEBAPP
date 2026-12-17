import { describe, expect, it } from 'vitest';
import { readBodySignals, supportsMoreWork, type Night } from './body-signals';

const TODAY = '2026-12-17';
const dayBefore = (n: number) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** Thirty-five nights around 70 ms, the last seven at `recent`. */
function nights(recent = 70, tonight: Partial<Night> = {}): Night[] {
  return Array.from({ length: 35 }, (_, n) => ({
    day: dayBefore(n),
    hrv: n < 7 ? recent : n % 2 === 0 ? 64 : 76,
    restingHr: n % 2 === 0 ? 46 : 48,
    sleepMinutes: 450,
    ...(n === 0 ? tonight : {}),
  }));
}

const read = (over: Partial<Parameters<typeof readBodySignals>[0]> = {}) =>
  readBodySignals({
    today: TODAY,
    nights: nights(),
    fatigueLevel: 'FRESH',
    hardDays: [],
    ...over,
  });
const status = (signals: ReturnType<typeof read>, key: string) =>
  signals.find((signal) => signal.key === key)?.status;

describe('readBodySignals', () => {
  it('supports more work when every figure is in the athlete’s range', () => {
    const signals = read();
    expect(signals.map((signal) => signal.key)).toEqual([
      'HRV_TREND',
      'HRV_NIGHT',
      'RESTING_HR',
      'SLEEP',
      'FATIGUE',
      'HARD_WORK',
    ]);
    expect(signals[0]).toMatchObject({ value: '70 ms', reference: '67 à 73 ms' });
    expect(supportsMoreWork(signals)).toBe(true);
  });

  it('reads a week of nights outside the range, below or above', () => {
    expect(status(read({ nights: nights(60) }), 'HRV_TREND')).toBe('LOW');
    expect(status(read({ nights: nights(85) }), 'HRV_TREND')).toBe('HIGH');
    expect(supportsMoreWork(read({ nights: nights(85) }))).toBe(false);
  });

  it.each([
    ['HRV_NIGHT', { hrv: 45 }, 'LOW'],
    ['RESTING_HR', { restingHr: 55 }, 'HIGH'],
    ['SLEEP', { sleepMinutes: 340 }, 'LOW'],
  ])('one bad figure last night is enough to add nothing: %s', (key, tonight, expected) => {
    const signals = read({ nights: nights(70, tonight) });
    expect(status(signals, key)).toBe(expected);
    expect(supportsMoreWork(signals)).toBe(false);
  });

  it('asks for two days since the last hard session, and no more than one this week', () => {
    expect(status(read({ hardDays: [dayBefore(1)] }), 'HARD_WORK')).toBe('HIGH');
    expect(status(read({ hardDays: [dayBefore(2)] }), 'HARD_WORK')).toBe('GOOD');
    expect(status(read({ hardDays: [dayBefore(2), dayBefore(5)] }), 'HARD_WORK')).toBe('HIGH');
    expect(status(read({ hardDays: [dayBefore(8)] }), 'HARD_WORK')).toBe('GOOD');
  });

  it('adds nothing when last night was not measured', () => {
    expect(supportsMoreWork(read({ nights: nights().slice(1) }))).toBe(false);
  });

  it('adds nothing without an HRV range to read: no proof, no push', () => {
    const signals = read({ nights: nights().slice(0, 10) });
    expect(status(signals, 'HRV_TREND')).toBeUndefined();
    expect(supportsMoreWork(signals)).toBe(false);
  });
});
