import { describe, expect, it } from 'vitest';
import { hasWeekToShow, loadChange, missingTextLine } from './carnet-bilan';

describe('loadChange', () => {
  it('signs a rise and a fall against the week before', () => {
    expect(loadChange({ totalLoad: 413, prevTotalLoad: 350 })).toBe('+18 % sur la semaine d’avant');
    expect(loadChange({ totalLoad: 280, prevTotalLoad: 350 })).toBe('-20 % sur la semaine d’avant');
  });

  it('says nothing without a week before', () => {
    expect(loadChange({ totalLoad: 400, prevTotalLoad: 0 })).toBeNull();
  });
});

describe('a week without the coach’s text (ADR-196)', () => {
  it('says why the text is missing', () => {
    expect(missingTextLine('pro')).toContain('SharpIt Pro');
    expect(missingTextLine('consent')).toContain('accord');
    expect(missingTextLine(null)).toBeNull();
  });

  it('lists a computed week only when something was planned or done', () => {
    expect(hasWeekToShow({ sessionsDone: 0, sessionsPlanned: 0 })).toBe(false);
    expect(hasWeekToShow({ sessionsDone: 0, sessionsPlanned: 2 })).toBe(true);
    expect(hasWeekToShow(null)).toBe(false);
  });
});
