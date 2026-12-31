import { describe, expect, it } from 'vitest';
import {
  computeAwakeMinutes,
  resolveSleepNightStatus,
  sleepAdequacySignalForNight,
} from '@sharpit/server/lib/presentation/sleep/sleep';
import { mapSleepScoreToAdequacy } from '@sharpit/app/lib/sleep/sleep-scoring';
import { mapSleepAdequacySignalToDisplay } from '@sharpit/app/lib/today/dashboard/today-mapping';

describe('resolveSleepNightStatus', () => {
  it('is present when tonight has sleep minutes', () => {
    expect(resolveSleepNightStatus('2026-07-25', 420, '2026-07-25')).toBe('present');
  });

  it('is pending on the live day before sleep syncs', () => {
    expect(resolveSleepNightStatus('2026-07-25', null, '2026-07-25')).toBe('pending');
    expect(resolveSleepNightStatus('2026-07-25', 0, '2026-07-25')).toBe('pending');
  });

  it('is missing on a past day without sleep rows', () => {
    expect(resolveSleepNightStatus('2026-07-20', null, '2026-07-25')).toBe('missing');
  });
});

describe('sleepAdequacySignalForNight', () => {
  it('never maps a missing night to insuffisant', () => {
    expect(sleepAdequacySignalForNight('pending', null)).toBe('PENDING');
    expect(sleepAdequacySignalForNight('missing', null)).toBe('MISSING');
    expect(mapSleepAdequacySignalToDisplay('PENDING').label).toMatch(/pas encore/i);
    expect(mapSleepAdequacySignalToDisplay('MISSING').label).toMatch(/pas de données/i);
  });

  it('maps real scores only when the night is present', () => {
    expect(sleepAdequacySignalForNight('present', 95)).toBe('EXCELLENT');
    expect(sleepAdequacySignalForNight('present', 50)).toBe('INSUFFICIENT');
    expect(mapSleepScoreToAdequacy(null)).toBeNull();
  });
});

describe('computeAwakeMinutes', () => {
  // Garmin's 7 h 42 leaves the waking out: its stages add up to it, and 0 min awake was shown.
  const stages = { totalSleepMin: 462, deepMin: 67, remMin: 90, lightMin: 305 };

  it("takes the watch's own time awake", () => {
    expect(computeAwakeMinutes({ ...stages, todayEntry: { sleepAwakeMin: 55 } })).toBe(55);
  });

  it('works it out of the stages when the watch gave none', () => {
    const night = { ...stages, totalSleepMin: 480, todayEntry: { sleepAwakeMin: null } };
    expect(computeAwakeMinutes(night)).toBe(18);
  });
});
