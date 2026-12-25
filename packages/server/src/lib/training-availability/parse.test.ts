import { describe, expect, it } from 'vitest';
import {
  hasDeclaredAvailability,
  normalizeTrainingAvailability,
  sanitizeTrainingAvailabilityForPersist,
} from '@sharpit/server/lib/training-availability/parse';
import {
  EMPTY_TRAINING_AVAILABILITY,
  orderWeekdays,
  weekdayLabels,
} from '@sharpit/app/lib/training-availability/types';

describe('normalizeTrainingAvailability', () => {
  it('reads a declared rhythm', () => {
    expect(
      normalizeTrainingAvailability({
        version: 1,
        targetSessionsPerWeek: 4,
        availableWeekdays: [2, 4, 6],
      }),
    ).toEqual({ version: 1, targetSessionsPerWeek: 4, availableWeekdays: [2, 4, 6] });
  });

  it('keeps the speed work asked for, and drops a word it does not know (ADR-234)', () => {
    const asked = { version: 1, targetSessionsPerWeek: 4, availableWeekdays: [2, 4] };
    expect(normalizeTrainingAvailability({ ...asked, sprints: 'hills' }).sprints).toBe('hills');
    expect(normalizeTrainingAvailability({ ...asked, sprints: 'flat out' })).toEqual(asked);
  });

  // An athlete who predates the column must still get a coach prompt.
  it('degrades anything unreadable to nothing declared', () => {
    for (const raw of [null, undefined, 'nope', 42, []]) {
      expect(normalizeTrainingAvailability(raw)).toEqual(EMPTY_TRAINING_AVAILABILITY);
    }
  });

  it('drops a count outside the plausible range rather than clamping it', () => {
    expect(normalizeTrainingAvailability({ targetSessionsPerWeek: 0 }).targetSessionsPerWeek).toBe(
      null,
    );
    expect(normalizeTrainingAvailability({ targetSessionsPerWeek: 15 }).targetSessionsPerWeek).toBe(
      null,
    );
    expect(
      normalizeTrainingAvailability({ targetSessionsPerWeek: 3.5 }).targetSessionsPerWeek,
    ).toBe(null);
  });

  it('keeps the two answers independent', () => {
    expect(normalizeTrainingAvailability({ targetSessionsPerWeek: 3 })).toEqual({
      version: 1,
      targetSessionsPerWeek: 3,
      availableWeekdays: [],
    });
    expect(normalizeTrainingAvailability({ availableWeekdays: [1] })).toEqual({
      version: 1,
      targetSessionsPerWeek: null,
      availableWeekdays: [1],
    });
  });

  it('discards day values that are not weekdays', () => {
    expect(
      normalizeTrainingAvailability({ availableWeekdays: [1, 7, -1, 'lundi', 2.5, 3] })
        .availableWeekdays,
    ).toEqual([1, 3]);
  });

  it('deduplicates and stores Monday first', () => {
    expect(
      normalizeTrainingAvailability({ availableWeekdays: [0, 6, 1, 1] }).availableWeekdays,
    ).toEqual([1, 6, 0]);
  });
});

describe('sanitizeTrainingAvailabilityForPersist', () => {
  it('lets an explicit null clear the column', () => {
    expect(sanitizeTrainingAvailabilityForPersist(null)).toBeNull();
  });

  it('normalises anything else before it is written', () => {
    expect(
      sanitizeTrainingAvailabilityForPersist({
        targetSessionsPerWeek: 5,
        availableWeekdays: [3, 3],
      }),
    ).toEqual({ version: 1, targetSessionsPerWeek: 5, availableWeekdays: [3] });
  });
});

describe('intensity', () => {
  it('keeps a known intensity and drops an unknown one', () => {
    expect(
      normalizeTrainingAvailability({
        targetSessionsPerWeek: 3,
        availableWeekdays: [2],
        intensity: 'steady',
      }),
    ).toEqual({
      version: 1,
      targetSessionsPerWeek: 3,
      availableWeekdays: [2],
      intensity: 'steady',
    });
    expect(normalizeTrainingAvailability({ availableWeekdays: [2], intensity: 'brutal' })).toEqual({
      version: 1,
      targetSessionsPerWeek: null,
      availableWeekdays: [2],
    });
  });
});

describe('hasDeclaredAvailability', () => {
  it('is false only when neither answer was given', () => {
    expect(hasDeclaredAvailability(EMPTY_TRAINING_AVAILABILITY)).toBe(false);
    expect(
      hasDeclaredAvailability({ version: 1, targetSessionsPerWeek: 3, availableWeekdays: [] }),
    ).toBe(true);
    expect(
      hasDeclaredAvailability({ version: 1, targetSessionsPerWeek: null, availableWeekdays: [5] }),
    ).toBe(true);
  });
});

describe('weekday ordering and labels', () => {
  it('orders Monday first and keeps Sunday last', () => {
    expect(orderWeekdays([0, 3, 1])).toEqual([1, 3, 0]);
  });

  it('labels the days the coach prompt will read', () => {
    expect(weekdayLabels([0, 2, 4])).toEqual(['Mardi', 'Jeudi', 'Dimanche']);
  });
});

describe('the structured week (ADR-152)', () => {
  it('keeps the readable fields of the athlete own week', () => {
    const week = normalizeTrainingAvailability({
      availableWeekdays: [1, 4, 6, 0],
      earliestStart: '07:30',
      latestEnd: '20:00',
      days: {
        1: {
          slots: [
            { start: '12:00', end: '14:00' },
            { start: '18:00', end: '20:00' },
          ],
          length: 'long',
        },
        2: { length: 'short' },
        6: { sports: ['RUN', 'KAYAK'] },
      },
      minHoursBetweenSessions: 4,
    });
    expect(week.earliestStart).toBe('07:30');
    expect(week.latestEnd).toBe('20:00');
    expect(week.days?.['1']?.slots).toHaveLength(2);
    expect(week.days?.['1']?.length).toBe('long');
    expect(week.days?.['6']?.sports).toEqual(['RUN']);
    expect(week.minHoursBetweenSessions).toBe(4);
  });

  it('drops what it cannot read instead of failing the profile', () => {
    const week = normalizeTrainingAvailability({
      availableWeekdays: [2],
      earliestStart: '21:00',
      latestEnd: '07:00',
      days: {
        9: { length: 'long' },
        3: { slots: [{ start: '14:00', end: '12:00' }], length: 'huge' },
      },
      minHoursBetweenSessions: 40,
    });
    expect(week).toEqual({ version: 1, targetSessionsPerWeek: null, availableWeekdays: [2] });
  });
});
