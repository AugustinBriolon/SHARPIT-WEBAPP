import { describe, expect, it } from 'vitest';
import { addDays } from 'date-fns';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { buildWeek, type WeekEngineInput } from './week-engine';

const START = new Date(2026, 6, 20); // Monday

/** A triathlete toward a full distance, trained enough for a week of `load`. */
function triathlete(load: number, gate: Partial<GateContext> = {}): WeekEngineInput {
  return {
    start: START,
    days: 7,
    gate: baseContext({
      decision: decisionState({ overallVerdict: 'TRAIN_HARD', confidenceTier: 'HIGH' } as never),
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

  describe('intensity all season long (ADR-228)', () => {
    const hardOf = (week: ReturnType<typeof buildWeek>) =>
      week.sessions.filter((s) => ['TEMPO', 'THRESHOLD', 'VO2MAX'].includes(s.intensity));
    /** Twelve weeks of base, a year before the race. */
    const season = Array.from({ length: 12 }, (_, i) => {
      const start = addDays(START, i * 7);
      const input = triathlete(260, {
        now: start,
        declaredSessionsPerWeek: 5,
        planWeeks: [{ weekStart: start, phase: 'BASE', targetLoad: 260 }],
        dailyTrainingStress: Array.from({ length: 42 }, (__, d) => ({
          date: addDays(start, -d - 1),
          load: 260 / 7,
        })),
      });
      return buildWeek({ ...input, start });
    });

    it('holds a hard session every week, however far the race is', () => {
      expect(season.filter((week) => hardOf(week).length === 0)).toEqual([]);
    });

    it('changes effort, sport and session from week to week', () => {
      const hard = season.flatMap(hardOf);
      expect(new Set(hard.map((s) => s.intensity)).size).toBe(3);
      expect(new Set(hard.map((s) => s.type)).size).toBeGreaterThanOrEqual(2);
      expect(new Set(hard.map((s) => s.title)).size).toBeGreaterThanOrEqual(6);
    });

    it('keeps one hard session in a light week', () => {
      const light = triathlete(200, {
        planWeeks: [{ weekStart: START, phase: 'BASE', targetLoad: 200, isDeload: true }],
      });
      expect(hardOf(buildWeek(light))).toHaveLength(1);
    });
  });

  describe('what a coach would refuse (ADR-229)', () => {
    const peak = (week: number, gate: Partial<GateContext> = {}) => {
      const start = addDays(START, week * 7);
      const input = triathlete(650, {
        now: start,
        planWeeks: [{ weekStart: start, phase: 'PEAK', targetLoad: 650 }],
        dailyTrainingStress: Array.from({ length: 42 }, (_, d) => ({
          date: addDays(start, -d - 1),
          load: 650 / 7,
        })),
        ...gate,
      });
      return { ...input, start };
    };
    const tempoIn = (session: ReturnType<typeof buildWeek>['sessions'][number]) =>
      (session.endurancePrescription?.blocks ?? []).some((block) =>
        block.steps.some((step) => step.kind === 'interval' && step.effort === 'TEMPO'),
      );

    it('trains a long race at its own effort, in the long outing every other week', () => {
      const weeks = [0, 1, 2, 3].map((week) => buildWeek(peak(week)));
      const longs = weeks.map((week) =>
        week.sessions.filter((s) => s.intensity === 'ENDURANCE' && s.type !== 'STRENGTH'),
      );
      expect(longs.filter((week) => week.some(tempoIn))).toHaveLength(2);
      expect(weeks.flatMap((week) => week.sessions).some((s) => s.intensity === 'TEMPO')).toBe(
        true,
      );
    });

    it('keeps intensity off the day after last week’s long ride', () => {
      const input = peak(0);
      const sunday = {
        id: 'long',
        date: addDays(START, -1),
        type: 'BIKE' as const,
        intensity: 'ENDURANCE' as const,
        completed: true,
        load: 180,
        durationMin: 240,
      };
      const week = buildWeek({ ...input, gate: { ...input.gate, existingSessions: [sunday] } });
      const monday = week.sessions.filter((s) => s.dayOffset === 0);
      expect(monday.every((s) => ['ENDURANCE', 'RECOVERY'].includes(s.intensity))).toBe(true);
    });

    it('leaves the two days before the race short and easy', () => {
      const input = peak(0);
      const race = '2026-07-26'; // Sunday
      const week = buildWeek({ ...input, races: [race] });
      const last = week.sessions.filter((s) => s.dayOffset === 4 || s.dayOffset === 5);
      expect(last.every((s) => s.durationMin <= 45 && s.intensity !== 'THRESHOLD')).toBe(true);
    });

    it('asks more when the hard sessions felt light', () => {
      const input = peak(1);
      const felt = [3, 4, 3, 4].flatMap((rpe) =>
        (['RUN', 'BIKE', 'SWIM'] as const).map((type) => ({
          type,
          intensity: 'TEMPO' as const,
          rpe,
        })),
      );
      const work = (week: ReturnType<typeof buildWeek>) =>
        week.sessions
          .filter((s) => ['TEMPO', 'THRESHOLD', 'VO2MAX'].includes(s.intensity))
          .reduce((sum, s) => sum + s.durationMin, 0);
      const more = buildWeek({ ...input, profile: { ...input.profile, feltEfforts: felt } });
      expect(work(more)).toBeGreaterThanOrEqual(work(buildWeek(input)));
    });

    it('holds the load of an athlete without a season who does everything asked', () => {
      const daily = Array.from({ length: 42 }, (_, d) => ({
        date: addDays(START, -d - 1),
        load: 240 / 7,
      }));
      const asked: number[] = [];
      for (let week = 0; week < 12; week += 1) {
        const start = addDays(START, week * 7);
        const base = triathlete(0, {
          now: start,
          planWeeks: [],
          declaredSessionsPerWeek: 5,
          dailyTrainingStress: daily,
        });
        const built = buildWeek({ ...base, start, profile: { ...base.profile, goal: null } });
        asked.push(built.sessions.reduce((sum, s) => sum + s.load, 0));
        built.sessions.forEach((s) =>
          daily.push({ date: addDays(start, s.dayOffset), load: s.load }),
        );
      }
      // It slid to 180 over the same weeks before.
      expect(Math.max(...asked.slice(8))).toBeGreaterThanOrEqual(240 * 0.85);
    });
  });
});
