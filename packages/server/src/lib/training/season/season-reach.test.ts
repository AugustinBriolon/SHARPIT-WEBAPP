import { describe, expect, it } from 'vitest';
import { baseContext } from '@sharpit/server/lib/plan-gate/test-fixtures';
import type { TrainingAvailability } from '@sharpit/app/lib/training-availability/types';
import type { WeekEngineInput } from '@sharpit/server/lib/coach/plan/week-engine/week-engine';
import { seasonReach } from './season-reach';

const FULL = { peakWeeklyHours: 13, longRideHours: 5, longRunHours: 2.5 };
const HALF = { peakWeeklyHours: 10, longRideHours: 3.5, longRunHours: 2 };

const slot = (start: string, end: string) => ({ slots: [{ start, end }] });

/** Two-hour slots in the week, a weekend kept for running: no ride can pass two hours. */
const BUSY_WEEK = {
  version: 1,
  targetSessionsPerWeek: null,
  availableWeekdays: [],
  days: {
    '0': { sports: ['RUN'] },
    '1': { ...slot('12:00', '14:00'), length: 'long' },
    '2': { ...slot('18:00', '20:00'), length: 'short' },
    '3': { ...slot('18:00', '20:00'), length: 'short' },
    '4': { ...slot('12:00', '14:00'), length: 'long' },
    '5': { ...slot('18:00', '20:00'), length: 'short' },
    '6': { sports: ['RUN'] },
  },
} as TrainingAvailability;

function athlete(week: TrainingAvailability | undefined, sessions: number | null): WeekEngineInput {
  return {
    start: new Date(2026, 11, 28),
    days: 7,
    gate: baseContext({
      declaredWeek: week,
      declaredSessionsPerWeek: sessions,
      practicedSports: ['run', 'bike', 'swim', 'triathlon', 'strength'],
    }),
    targetLoad: null,
    phase: null,
    races: [],
    history: [],
    locale: 'fr',
    profile: {
      thresholds: { run: true, bike: true, swim: true },
      goal: {
        date: '2027-10-10',
        discipline: 'TRIATHLON',
        runM: 42_195,
        bikeM: 180_000,
        swimM: 3800,
      },
    },
  };
}

describe('where the settings lead', () => {
  it('says the slots cannot hold the long ride, and which day would', () => {
    const reach = seasonReach(athlete(BUSY_WEEK, null), FULL, 4);
    expect(reach.enough).toBe(false);
    expect(reach.now.longRideMin).toBeLessThanOrEqual(120);
    expect(reach.lever?.openWeekday).not.toBeNull();
    expect(reach.lever!.reach.longRideMin).toBeGreaterThanOrEqual(240);
    expect(reach.lever!.reach.hours).toBeGreaterThan(reach.now.hours);
  });

  it('asks nothing of settings that already hold the race', () => {
    const reach = seasonReach(athlete(undefined, 8), HALF, 6);
    expect(reach).toMatchObject({ enough: true, lever: null });
  });

  it('reads the settings, not today: a tired or sore athlete reaches the same', () => {
    const fresh = athlete(BUSY_WEEK, 6);
    const tired = {
      ...fresh,
      gate: { ...fresh.gate, fatigueTrainingCapacity: 'REST_ONLY' as const },
    };
    expect(seasonReach(tired, FULL, 4)).toEqual(seasonReach(fresh, FULL, 4));
  });
});
