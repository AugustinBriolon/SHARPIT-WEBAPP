import { describe, expect, it } from 'vitest';
import { firstFreeStart } from '@sharpit/server/lib/integrations/google/google-sync';
import { normalizeTrainingAvailability } from './parse';
import { dayWindows } from './day-windows';

const week = normalizeTrainingAvailability({
  availableWeekdays: [1, 2, 3, 4, 5, 6, 0],
  earliestStart: '07:30',
  latestEnd: '20:00',
  days: {
    1: {
      slots: [
        { start: '17:30', end: '19:30' },
        { start: '12:00', end: '14:00' },
      ],
    },
    3: { slots: [{ start: '18:00', end: '20:00' }] },
    5: { slots: [{ start: '12:00', end: '14:00' }] },
  },
});
const start = (day: string, minutes: number, busy: { start: string; end: string }[] = []) =>
  firstFreeStart(day, minutes, busy, 'Europe/Paris', dayWindows(week, day));

describe('the hour a session is given', () => {
  it('stands in a slot of its day, the first that holds it', () => {
    expect(start('2026-12-28', 55)).toBe('12:00');
    expect(start('2026-12-30', 45)).toBe('18:00');
  });

  it('goes to the next slot when the calendar takes the first', () => {
    const lunch = [{ start: '2026-12-28T11:00:00Z', end: '2026-12-28T13:00:00Z' }];
    expect(start('2026-12-28', 55, lunch)).toBe('17:30');
  });

  it('keeps to the declared hours when no slot holds it, never at dawn', () => {
    expect(start('2026-12-30', 150)).toBe('07:30');
    expect(start('2026-12-29', 45)).toBe('07:30');
  });

  it('reads no working slot on a public holiday', () => {
    expect(start('2027-01-01', 70)).toBe('07:30');
  });

  it('keeps the wide day for an athlete who declared nothing', () => {
    const none = normalizeTrainingAvailability(null);
    expect(
      firstFreeStart('2026-12-28', 60, [], 'Europe/Paris', dayWindows(none, '2026-12-28')),
    ).toBe('06:00');
  });
});
