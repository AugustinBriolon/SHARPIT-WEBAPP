import { addDays, format, startOfWeek } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { computeTrainingLoad } from '@sharpit/server/lib/training/load/training-load';
import { dayKeyOf, trainingLoadAt, weekKeyOf } from './week-key';

describe('weekKeyOf', () => {
  it('is the local Monday of every day across four years', () => {
    for (let i = 0; i < 4 * 366; i += 1) {
      const date = addDays(new Date(2025, 0, 1, 13), i);
      expect(weekKeyOf(date)).toBe(format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd'));
      expect(dayKeyOf(date)).toBe(format(date, 'yyyy-MM-dd'));
    }
  });
});

describe('trainingLoadAt', () => {
  it('reads what computeTrainingLoad reads, for every day of a history', () => {
    const stress = Array.from({ length: 120 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 5, 1 + i, 12)),
      load: (i * 37) % 90,
    }));
    for (let i = 0; i < 130; i += 5) {
      const ref = new Date(2026, 5, 1 + i);
      expect(trainingLoadAt(stress, ref)).toEqual(computeTrainingLoad([...stress], ref));
    }
  });
});
