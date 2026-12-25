import { describe, expect, it } from 'vitest';
import { addDays } from 'date-fns';
import { baseContext } from '@sharpit/server/lib/plan-gate/test-fixtures';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { buildWeek, type WeekEngineInput } from './week-engine';

const START = new Date(2026, 6, 20); // Monday

/** A triathlete toward a full distance, trained enough for a week of `load`. */
function triathlete(load: number, gate: Partial<GateContext> = {}): WeekEngineInput {
  return {
    start: START,
    days: 7,
    gate: baseContext({
      practicedSports: ['run', 'bike', 'swim', 'triathlon', 'strength'],
      declaredSessionsPerWeek: 7,
      dailyTrainingStress: Array.from({ length: 42 }, (_, i) => ({
        date: addDays(START, -i - 1),
        load: load / 7,
      })),
      planWeeks: [{ weekStart: START, phase: 'BUILD', targetLoad: load }],
      ...gate,
    }),
    targetLoad: null,
    phase: null,
    races: [],
    // Kept for weeks on the bike and on foot, the pool left aside.
    history: Array.from({ length: 24 }, (_, i) => ({
      date: `2026-07-${String((i % 18) + 1).padStart(2, '0')}`,
      type: i % 2 ? ('BIKE' as const) : ('RUN' as const),
      intensity: 'ENDURANCE' as const,
      completed: true,
    })),
    locale: 'fr',
    profile: {
      thresholds: { run: true, bike: true, swim: true },
      goal: { date: '2027-06-20', discipline: 'TRIATHLON', runM: 42_195, bikeM: 180_000 },
    },
  };
}

const minutesOf = (week: ReturnType<typeof buildWeek>, type: string) =>
  Math.max(0, ...week.sessions.filter((s) => s.type === type).map((s) => s.durationMin));

describe('a week of the season (ADR-226)', () => {
  it('keeps every sport of the race, however little one was kept', () => {
    const types = new Set(buildWeek(triathlete(450)).sessions.map((s) => s.type));
    expect(types).toEqual(new Set(['RUN', 'BIKE', 'SWIM', 'STRENGTH']));
  });

  it('holds a long run beside the long ride', () => {
    const week = buildWeek(triathlete(600));
    expect(minutesOf(week, 'BIKE')).toBeGreaterThan(120);
    expect(minutesOf(week, 'RUN')).toBeGreaterThanOrEqual(90);
  });

  it('puts the long day where there is most room among those marked long', () => {
    const day = (start: string, end: string) => ({
      length: 'long' as const,
      slots: [{ start, end }],
    });
    const week = buildWeek(
      triathlete(600, {
        declaredWeek: {
          version: 1,
          targetSessionsPerWeek: 7,
          availableWeekdays: [],
          days: { '1': day('12:00', '14:00'), '6': day('08:00', '14:00') },
        } as GateContext['declaredWeek'],
      }),
    );
    const [longest] = [...week.sessions].sort((a, b) => b.durationMin - a.durationMin);
    expect(longest.type).toBe('BIKE');
    expect(addDays(START, longest.dayOffset).getDay()).toBe(6);
  });

  it('takes the plan’s B-race week as it is, its taper already off', () => {
    const race = { date: '2026-07-26', priority: 'B' as const };
    const input = triathlete(400);
    const week = buildWeek({ ...input, races: [race.date], stepRaces: [race] });
    expect(week.targetLoad).toBe(400);
  });
});
