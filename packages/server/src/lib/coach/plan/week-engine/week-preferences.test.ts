import { describe, expect, it } from 'vitest';
import { baseContext } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { freeIntervals, longestFree, readFocus, startTimeFor } from './week-preferences';

describe('readFocus', () => {
  it('reads sports wanted, refused, and the week asked, in French and English', () => {
    const fr = readFocus('Plus de vélo, pas de natation et une semaine légère');
    expect([...fr.more]).toEqual(['BIKE']);
    expect([...fr.none]).toEqual(['SWIM']);
    expect(fr.lighter).toBe(true);

    const en = readFocus('no strength, more running, hard week');
    expect([...en.none]).toEqual(['STRENGTH']);
    expect([...en.more]).toEqual(['RUN']);
    expect(en.harder).toBe(true);
  });

  it('does not read a refused word as asked', () => {
    expect(readFocus('pas de semaine légère').lighter).toBe(false);
    expect(readFocus(null)).toEqual({
      more: new Set(),
      none: new Set(),
      lighter: false,
      harder: false,
    });
  });
});

describe('the hours of a day', () => {
  const day = '2026-07-20';

  it('holds the day’s slots inside the athlete’s hours, less their calendar', () => {
    const gate = baseContext({
      declaredWeek: {
        version: 1,
        targetSessionsPerWeek: null,
        availableWeekdays: [],
        earliestStart: '07:00',
        days: {
          '1': {
            slots: [
              { start: '06:00', end: '09:00' },
              { start: '18:00', end: '20:00' },
            ],
          },
        },
      },
      busyBlocks: [{ dayKey: day, start: '07:30', end: '08:30' }],
    });
    const free = freeIntervals(gate, day, 1);
    expect(free).toEqual([
      { start: 420, end: 450 },
      { start: 510, end: 540 },
      { start: 1080, end: 1200 },
    ]);
    expect(longestFree(free)).toBe(120);
    expect(startTimeFor(free, 60, false, null)).toBe('18:00');
  });

  it('sets no hours for a day that declares none', () => {
    expect(freeIntervals(baseContext(), day, 1)).toBeNull();
    expect(startTimeFor(null, 60, false, null)).toBeNull();
  });

  it('ends a hard session two hours before bed', () => {
    const free = [{ start: 6 * 60, end: 22 * 60 }];
    expect(startTimeFor(free, 60, true, 21 * 60 + 30)).toBe('06:00');
    expect(startTimeFor([{ start: 18 * 60, end: 22 * 60 }], 60, true, 21 * 60)).toBe('18:00');
  });
});
