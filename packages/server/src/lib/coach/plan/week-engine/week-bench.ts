import { addDays, format } from 'date-fns';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import { auditWeeks } from './coach-audit';
import type { EngineWeek, WeekEngineInput } from './week-engine';

/**
 * What a week is worth, measured without the engine's own score (ADR-239): each figure is counted on
 * the finished week, so a change to the search cannot grade itself.
 */
export type WeekMeasures = {
  weeks: number;
  /** Mean share of the asked load the week misses or passes, in percent. */
  loadGapPct: number;
  /** Weeks more than a quarter under the load they were sized for. */
  under25Pct: number;
  /** Weeks more than a tenth over that load. */
  over10Pct: number;
  /** Weeks over one and a half times the mean of the last four, for an athlete who trains. */
  steep: number;
  /** A sport of the race the athlete could train that week, and that is not in it. */
  raceSportsMissing: number;
  /** Weeks of four sessions or more with no outing clearly long. */
  noLong: number;
  /** A hard session beside another hard one, or the day after a long outing. */
  badNeighbours: number;
  /** Strength on the eve of a hard session. */
  strengthOnEve: number;
  /** Foster's monotony over 2. */
  monotonous: number;
  /** Mean share of sessions standing on a weekday the athlete does keep. */
  habitFitPct: number;
  /** Of the load asked for, what the athlete would really carry, by the habits hidden from the engine. */
  carriedPct?: number;
  /** Chance the week's hard and long sessions are really done, by the same hidden habits. */
  keyKeptPct?: number;
  rejected: number;
  auditFailures: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
};

const HARD = (intensity: string) => PLAN_GATE_HIGH_INTENSITY.has(intensity);
const RACE_SPORTS: Record<string, string[]> = {
  RUN: ['RUN'],
  TRAIL: ['RUN'],
  BIKE: ['BIKE'],
  SWIM: ['SWIM'],
  TRIATHLON: ['BIKE', 'RUN', 'SWIM'],
  DUATHLON: ['RUN', 'BIKE'],
  SWIMRUN: ['RUN', 'SWIM'],
};
const quantile = (values: number[], q: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))] ??
  0;

export function proposalsOf(input: WeekEngineInput, week: EngineWeek): GateProposal[] {
  return week.sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: format(addDays(input.start, s.dayOffset), 'yyyy-MM-dd'),
    startTime: s.startTime,
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
    title: s.title,
    rationale: s.rationale,
    strengthPrescription: s.strengthPrescription ?? null,
    endurancePrescription: s.endurancePrescription ?? null,
    brick: s.brick ?? null,
  }));
}

/** Share of the weekday's sessions the athlete completed; null with too little to say. */
export function weekdayKept(input: WeekEngineInput, weekday: number): number | null {
  const on = input.history.filter((h) => new Date(`${h.date}T12:00:00`).getDay() === weekday);
  return on.length < 3 ? null : on.filter((h) => h.completed).length / on.length;
}

export function measureWeeks(
  inputs: readonly WeekEngineInput[],
  build: (input: WeekEngineInput) => EngineWeek,
  truth?: readonly (readonly number[])[],
): WeekMeasures {
  const carried: number[] = [];
  const keys: number[] = [];
  const times: number[] = [];
  const gaps: number[] = [];
  const fits: number[] = [];
  const count = {
    under: 0,
    over: 0,
    steep: 0,
    missing: 0,
    noLong: 0,
    near: 0,
    eve: 0,
    mono: 0,
    rejected: 0,
  };
  const audited = inputs.map((input, id) => {
    const from = performance.now();
    const week = build(input);
    times.push(performance.now() - from);
    const gate = evaluatePlan(
      { ...input.gate, planWindow: { start: input.start, days: input.days } },
      proposalsOf(input, week),
    );
    const { sessions } = week;
    const load = sessions.reduce((sum, s) => sum + s.load, 0);
    if (week.targetLoad > 0 && sessions.length > 0) {
      const gap = (load - week.targetLoad) / week.targetLoad;
      gaps.push(Math.abs(gap));
      count.under += Number(gap < -0.25);
      count.over += Number(gap > 0.1);
    }
    const lately =
      input.gate.dailyTrainingStress
        .filter(({ date }) => date >= addDays(input.start, -28) && date < input.start)
        .reduce((sum, entry) => sum + (entry.load ?? 0), 0) / 4;
    if (input.days === 7 && lately >= 100) {
      count.steep += Number(load > lately * 1.5);
    }
    const chance = truth?.[id];
    if (chance && week.targetLoad > 0) {
      const at = (offset: number) => chance[addDays(input.start, offset).getDay()];
      const held = sessions.reduce((sum, s) => sum + s.load * at(s.dayOffset), 0);
      carried.push(Math.min(1, held / week.targetLoad));
      const long = [...sessions].sort((a, b) => b.durationMin - a.durationMin)[0];
      const key = sessions.filter((s) => HARD(s.intensity) || s === long);
      keys.push(...key.map((s) => at(s.dayOffset)));
    }
    count.rejected += gate.sessions.filter((s) => s.status === 'REJECTED').length;
    const endurance = sessions.filter((s) => ['RUN', 'BIKE', 'SWIM'].includes(s.type));
    const practiced = input.gate.practicedSports as readonly string[];
    const goal = input.profile?.goal;
    const ahead = goal?.date ? new Date(goal.date).getTime() > input.start.getTime() : false;
    if (goal?.discipline && ahead && endurance.length >= 3) {
      const wanted = RACE_SPORTS[goal.discipline].filter(
        (sport) => practiced.includes(sport.toLowerCase()) || practiced.includes('triathlon'),
      );
      count.missing += wanted.filter((sport) => !endurance.some((s) => s.type === sport)).length;
    }
    const easy = endurance
      .filter((s) => !HARD(s.intensity))
      .sort((a, b) => b.durationMin - a.durationMin);
    const mean =
      easy.slice(1).reduce((sum, s) => sum + s.durationMin, 0) / Math.max(1, easy.length - 1);
    count.noLong += Number(
      sessions.length >= 4 && easy.length >= 2 && easy[0].durationMin < mean * 1.3,
    );
    const hard = sessions.filter((s) => HARD(s.intensity)).map((s) => s.dayOffset);
    const long = easy[0]?.durationMin >= 90 ? easy[0].dayOffset : null;
    count.near += hard.filter(
      (d) => hard.includes(d + 1) || (long !== null && d === long + 1),
    ).length;
    count.eve += sessions.filter(
      (s) => s.type === 'STRENGTH' && s.intensity !== 'RECOVERY' && hard.includes(s.dayOffset + 1),
    ).length;
    if (input.days === 7 && sessions.length >= 4) {
      const daily = Array.from({ length: 7 }, (_, d) =>
        sessions.filter((s) => s.dayOffset === d).reduce((sum, s) => sum + s.load, 0),
      );
      const avg = load / 7;
      const sd = Math.sqrt(daily.reduce((sum, d) => sum + (d - avg) ** 2, 0) / 7);
      count.mono += Number(sd > 0 && avg / sd > 2);
    }
    const kept = sessions
      .map((s) => weekdayKept(input, addDays(input.start, s.dayOffset).getDay()))
      .filter((k): k is number => k !== null);
    if (kept.length > 0) {
      fits.push(kept.reduce((a, b) => a + b, 0) / kept.length);
    }
    return { id: `${id}`, input, week, gate };
  });
  const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const round = (value: number, digits = 1) => Number(value.toFixed(digits));
  return {
    weeks: inputs.length,
    loadGapPct: round(avg(gaps) * 100),
    under25Pct: count.under,
    over10Pct: count.over,
    steep: count.steep,
    raceSportsMissing: count.missing,
    noLong: count.noLong,
    badNeighbours: count.near,
    strengthOnEve: count.eve,
    monotonous: count.mono,
    habitFitPct: round(avg(fits) * 100),
    ...(truth ? { carriedPct: round(avg(carried) * 100), keyKeptPct: round(avg(keys) * 100) } : {}),
    rejected: count.rejected,
    auditFailures: auditWeeks(audited).reduce((sum, s) => sum + s.fail, 0),
    p50Ms: round(quantile(times, 0.5), 2),
    p95Ms: round(quantile(times, 0.95), 2),
    maxMs: round(Math.max(...times), 1),
  };
}
