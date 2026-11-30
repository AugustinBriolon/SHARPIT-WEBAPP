import { describe, expect, it } from 'vitest';
import {
  buildEndOfDayNarrativeCopy,
  pickTomorrowSessionHint,
  tonightWindDown,
} from '@sharpit/app/lib/daily-phase/evening-context';

const baseSleep = {
  recommendedBedtimeMin: 22 * 60 + 30,
  recommendedDurationMin: 480,
  debt7Min: null,
  hasSleepHistory: true,
  bedtimeTargetMin: 22 * 60 + 30,
};

describe('buildEndOfDayNarrativeCopy', () => {
  it('headline bilan today and focus on tonight recovery', () => {
    const copy = buildEndOfDayNarrativeCopy({
      sportLabel: 'Course',
      totalTssToday: 28,
      totalDurationMin: 14,
      effortLevel: 'light',
      completedSessionCount: 1,
      tomorrowSession: null,
      sleep: baseSleep,
      recoveryStress: true,
    });

    expect(copy.headline).toBe('Journée engagée. Récupère bien, le corps en demande');
    expect(copy.focusPriority).toMatch(/Coucher vers 22:00/);
    expect(copy.focusPriority).toMatch(/récupérer de la journée/);
    expect(copy.focusPriority).not.toMatch(/Demain :/);
  });

  it('adapts bedtime when session tomorrow morning', () => {
    const copy = buildEndOfDayNarrativeCopy({
      sportLabel: 'Course',
      totalTssToday: 50,
      totalDurationMin: 45,
      effortLevel: 'moderate',
      completedSessionCount: 1,
      tomorrowSession: {
        sportLabel: 'Course',
        startTime: '07:00',
        startHour: 7,
      },
      sleep: baseSleep,
      recoveryStress: false,
    });

    expect(copy.focusPriority).toMatch(/Coucher vers/);
    expect(copy.focusPriority).toMatch(/séance demain à 07:00/);
  });
});

describe('pickTomorrowSessionHint', () => {
  it('returns next day planned session', () => {
    const ref = new Date('2026-07-08T22:00:00');
    const hint = pickTomorrowSessionHint(ref, [
      {
        date: new Date('2026-07-09'),
        type: 'RUN',
        startTime: '07:30',
        completed: false,
      },
    ]);

    expect(hint?.sportLabel).toBe('Course');
    expect(hint?.startTime).toBe('07:30');
  });
});

describe('tonightWindDown', () => {
  it('starts winding down 45 min before the usual bedtime', () => {
    expect(tonightWindDown(baseSleep, null)).toEqual({
      bedtimeMin: 22 * 60 + 30,
      windDownStartMin: 21 * 60 + 45,
    });
  });

  it('brings bedtime forward for an early session tomorrow', () => {
    const tomorrow = { sportLabel: 'Natation', startTime: '07:00', startHour: 7 };
    expect(tonightWindDown(baseSleep, tomorrow)).toEqual({
      bedtimeMin: 21 * 60 + 45,
      windDownStartMin: 21 * 60,
    });
  });

  it('gives nothing without a bedtime to aim for', () => {
    const sleep = { ...baseSleep, recommendedBedtimeMin: null, bedtimeTargetMin: null };
    expect(tonightWindDown(sleep, null)).toBeNull();
  });
});
