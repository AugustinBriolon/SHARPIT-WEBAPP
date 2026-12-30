import { describe, expect, it } from 'vitest';
import { baseContext } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { raceOf } from '@sharpit/app/lib/goals/race-of-goal';
import { buildWeek, type WeekEngineInput } from './week-engine';

const goal = (more: object) =>
  ({
    title: 'Bayman XXL',
    raceFormat: 'Triathlon XXL',
    targetPerformance: null,
    discipline: null,
    runM: null,
    bikeM: null,
    swimM: null,
    ...more,
  }) as unknown as Parameters<typeof raceOf>[0];

describe('the race a season aims at', () => {
  it('is read from its words when it was saved before it had fields', () => {
    expect(raceOf(goal({}))).toMatchObject({ discipline: 'TRIATHLON', runM: 42195, bikeM: 180000 });
  });

  it('keeps its own fields when it has them, and is unknown when nothing says it', () => {
    const run = { discipline: 'RUN', runM: 10000 };
    expect(raceOf(goal(run))).toMatchObject(run);
    expect(raceOf(goal({ title: 'Mon défi', raceFormat: null })).discipline).toBeNull();
  });
});

describe('the days a week may use', () => {
  // Monday 28 December 2026, a week that holds New Year's Day.
  const start = new Date(2026, 11, 28);
  const week = (minute: number | null) =>
    buildWeek({
      start,
      days: 7,
      gate: baseContext({
        now: start,
        practicedSports: ['run', 'bike', 'swim'],
        declaredSessionsPerWeek: 7,
        publicHolidays: ['2027-01-01'],
        declaredWeek: {
          version: 1,
          targetSessionsPerWeek: 7,
          availableWeekdays: [],
          earliestStart: '07:30',
          latestEnd: '20:00',
        },
      }),
      targetLoad: null,
      phase: 'BASE',
      races: [],
      history: [],
      locale: 'fr',
      conditions: {
        usual: { weekday: { all: [] }, weekend: { all: [] } },
        clock: minute === null ? null : { dayId: '2026-12-28', minute },
        shortOfSleep: false,
        rough: [],
      },
    } satisfies WeekEngineInput).sessions;
  const monday = (minute: number | null) => week(minute).find((s) => s.dayOffset === 0);

  it('start today after the clock, and leave today when it is too late', () => {
    expect(monday(null)?.startTime).toBe('07:30');
    expect(monday(11 * 60 + 36)?.startTime).toBe('12:45');
    expect(monday(19 * 60 + 30)).toBeUndefined();
  });

  it('hold no swim on a public holiday', () => {
    expect(week(null).some((s) => s.dayOffset === 4 && s.type === 'SWIM')).toBe(false);
  });
});
