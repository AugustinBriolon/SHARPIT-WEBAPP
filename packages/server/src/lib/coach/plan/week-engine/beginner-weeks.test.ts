import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import type { TrainingBackground } from '@sharpit/app/lib/training-background/types';
import { baseContext } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { prescriptionMinutes, swimBoutsSession } from './session-library';
import { recordedHistories, sportHistories, swimBout } from './sport-history';
import { buildWeek, type EngineSession } from './week-engine';

/** A first triathlon, begun from what the athlete said, each week done as written (ADR-251). */
const START = new Date(2026, 3, 6); // Monday
const RACE = addDays(START, 7 * 12 - 1);
const key = (date: Date) => format(date, 'yyyy-MM-dd');
const SAID: TrainingBackground = {
  version: 1,
  sports: {
    run: { span: 'under_1_year', sessionsPerWeek: 1, continuousMin: 20 },
    bike: { span: 'returning', sessionsPerWeek: 1, continuousMin: 60 },
    swim: { span: 'returning', sessionsPerWeek: 1, continuousMin: 10 },
  },
};

function season(weeks: number) {
  const done: { date: Date; session: EngineSession }[] = [];
  return Array.from({ length: weeks }, (_, index) => {
    const start = addDays(START, index * 7);
    const log = done
      .filter(({ session }) => session.type !== 'STRENGTH')
      .map(({ date, session }) => ({
        type: session.type,
        date: key(date),
        minutes: session.durationMin,
        paceSecPerKm: null,
      }));
    const week = buildWeek({
      start,
      days: 7,
      gate: baseContext({
        now: addDays(start, -0.2),
        trainingDayId: key(addDays(start, -1)),
        athleteProfile: { hasThresholds: false },
        practicedSports: ['run', 'bike', 'swim', 'triathlon', 'strength'],
        declaredSessionsPerWeek: 4,
        dailyTrainingStress: done.map(({ date, session }) => ({ date, load: session.load })),
        planWeeks: [{ weekStart: start, phase: 'BASE', targetLoad: 240 + index * 7 }],
      }),
      targetLoad: null,
      phase: null,
      races: [key(RACE)],
      history: done.map(({ date, session }) => ({
        date: key(date),
        type: session.type as never,
        intensity: session.intensity,
        completed: true,
      })),
      locale: 'fr',
      profile: {
        thresholds: { run: false, bike: false, swim: false },
        goal: {
          date: key(RACE),
          discipline: 'TRIATHLON',
          runM: 5000,
          bikeM: 20000,
          swimM: 750,
        },
        histories: sportHistories(recordedHistories(log, key(start)), SAID),
        background: SAID,
      },
    });
    week.sessions.forEach((session) =>
      done.push({ date: addDays(start, session.dayOffset), session }),
    );
    return week;
  });
}

describe('the first weeks of a beginner who does everything', () => {
  const weeks = season(6);
  const minutes = weeks.map((week) => week.sessions.reduce((sum, s) => sum + s.durationMin, 0));

  it('never halves a week for having done the one before', () => {
    minutes.slice(1).forEach((now, i) => {
      expect(now, `week ${i + 2} of ${minutes.join(', ')}`).toBeGreaterThan(minutes[i]! * 0.85);
    });
  });

  it('keeps the three sports of the race every week', () => {
    for (const week of weeks) {
      expect(new Set(week.sessions.map((s) => s.type))).toEqual(
        new Set(['RUN', 'BIKE', 'SWIM', 'STRENGTH']),
      );
    }
  });

  it('swims by bouts until twenty minutes can be held, then in one go', () => {
    const swims = weeks.map((week) => week.sessions.find((s) => s.type === 'SWIM')!);
    expect(swims[0]!.title).toMatch(/^Natation · Petites longueurs \d+ × 2′$/);
    const longest = (session: EngineSession) =>
      Math.max(
        ...session.endurancePrescription!.blocks.flatMap((block) =>
          block.steps.filter((step) => step.kind === 'interval').map((step) => step.minutes),
        ),
      );
    expect(longest(swims[0]!)).toBeLessThanOrEqual(3);
    expect(longest(swims[5]!)).toBeGreaterThan(3);
  });
});

describe('what was said, beside what is recorded', () => {
  const recorded = (daysAgo: number[], start = '2026-04-13') =>
    recordedHistories(
      daysAgo.map((ago) => ({
        type: 'BIKE',
        date: key(addDays(new Date(`${start}T12:00:00`), -ago)),
        minutes: 45,
        paceSecPerKm: null,
      })),
      start,
    );
  const said = (sessionsPerWeek: number, continuousMin: number): TrainingBackground => ({
    version: 1,
    sports: { bike: { span: 'under_1_year', sessionsPerWeek, continuousMin } },
  });

  it('gives way over four weeks, not at the first outing', () => {
    const first = sportHistories(recorded([3]), said(3, 90)).BIKE!;
    expect(first.perWeek).toBeCloseTo(2.5);
    expect(first.longestRecentMin).toBe(90);
    const settled = sportHistories(recorded([3, 10, 17, 24]), said(3, 90)).BIKE!;
    expect(settled.perWeek).toBe(1);
    expect(settled.longestRecentMin).toBe(45);
  });

  it('does not take an outing by bouts for twenty minutes held', () => {
    const history = sportHistories(recorded([3]), said(1, 5)).BIKE!;
    expect(history.heldMin).toBe(8);
    expect(swimBout(history)).toBe(1);
  });

  it('writes swims by bouts as long as they say', () => {
    for (const bout of [1, 2, 3]) {
      for (const length of [20, 25, 30]) {
        expect(prescriptionMinutes(swimBoutsSession(length, bout))).toBe(length);
      }
    }
  });
});
