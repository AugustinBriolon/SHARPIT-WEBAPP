import { describe, expect, it } from 'vitest';
import { frenchPublicHolidays, frenchPublicHolidaysBetween } from './french-public-holidays';

describe('frenchPublicHolidays', () => {
  it('gives the eleven holidays of a year, the ones after Easter on their dates', () => {
    expect(frenchPublicHolidays(2026)).toEqual([
      '2026-01-01',
      '2026-04-06',
      '2026-05-01',
      '2026-05-08',
      '2026-05-14',
      '2026-05-25',
      '2026-07-14',
      '2026-08-15',
      '2026-11-01',
      '2026-11-11',
      '2026-12-25',
    ]);
    // Easter Monday, Ascension and Whit Monday of years with an early and a late Easter.
    expect(frenchPublicHolidays(2024)).toEqual(
      expect.arrayContaining(['2024-04-01', '2024-05-09', '2024-05-20']),
    );
    expect(frenchPublicHolidays(2038)).toEqual(
      expect.arrayContaining(['2038-04-26', '2038-06-03', '2038-06-14']),
    );
  });

  it('keeps those of a window, across a new year', () => {
    expect(frenchPublicHolidaysBetween('2026-12-20', '2027-01-03')).toEqual([
      '2026-12-25',
      '2027-01-01',
    ]);
  });
});
