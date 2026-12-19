import { addDays, format } from 'date-fns';
import type { PlanPhase } from '@prisma/client';
import type { GateContext, GateProposal, GateResult } from '@sharpit/app/lib/plan-gate/types';
import type { PracticedSportId } from '@sharpit/app/lib/practiced-sports';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import {
  baseContext,
  decisionState,
  physicalHealthData,
} from '@sharpit/server/lib/plan-gate/test-fixtures';
import { COACH_CHECKS, workMinutes } from './coach-audit';
import { LEVEL_RULES, type AthleteLevel } from './coach-knowledge';
import { buildWeek, type EngineWeek, type WeekEngineInput } from './week-engine';

/**
 * Every workflow the coach must handle (ADR-207): each sport profile SharpIt covers × each level
 * × each phase × each situation an athlete can be in. A workflow passes when its week is safe
 * (the Gate rejects nothing), sound (the coach audit's health checks hold) and right for the
 * athlete's sports and level.
 */

const START = new Date(2026, 6, 20); // Monday
const NOW = new Date(2026, 6, 19, 20);
const key = (offset: number) => format(addDays(START, offset), 'yyyy-MM-dd');
const HARD = (intensity: string) => PLAN_GATE_HIGH_INTENSITY.has(intensity);

export const SPORT_PROFILES: Record<string, PracticedSportId[]> = {
  runner: ['run'],
  cyclist: ['bike'],
  swimmer: ['swim'],
  triathlete: ['triathlon'],
  'run+bike': ['run', 'bike'],
  'run+strength': ['run', 'strength'],
  'strength-only': ['strength'],
  'mobility-only': ['mobility', 'stretching'],
  swimrun: ['run', 'swim'],
  'run+hike': ['run', 'hike'],
};

/** Weekly load each level trains at, and the sessions a week it asks for. */
export const LEVEL_PROFILES: Record<AthleteLevel, { load: number; sessions: number }> = {
  novice: { load: 0, sessions: 3 },
  intermediate: { load: 120, sessions: 4 },
  advanced: { load: 320, sessions: 6 },
  elite: { load: 650, sessions: 7 },
};

export const PHASES: (PlanPhase | null)[] = [null, 'BASE', 'BUILD', 'PEAK', 'TAPER', 'RACE'];

type Situation = { gate?: Partial<GateContext>; input?: Partial<WeekEngineInput>; empty?: boolean };

export const SITUATIONS: Record<string, Situation> = {
  plain: {},
  'three-days': { gate: { declaredWeekdays: [2, 4, 6], declaredSessionsPerWeek: 3 } },
  'trip-run-and-strength': {
    gate: {
      restrictions: [
        {
          startDate: key(1),
          endDate: key(5),
          trainingConstraint: 'FULL',
          allowedDisciplines: ['RUN', 'STRENGTH'],
        },
      ],
    },
  },
  'trip-nothing': {
    gate: {
      restrictions: [
        { startDate: key(0), endDate: key(3), trainingConstraint: 'NONE', allowedDisciplines: [] },
      ],
    },
  },
  injured: { gate: { activityStatus: { status: 'injured', untilDate: null } } },
  'sick-all-week': { gate: { activityStatus: { status: 'sick', untilDate: key(8) } }, empty: true },
  'knee-pain': {
    gate: {
      trainingZones: [
        {
          bodyRegion: 'Genou',
          type: 'PAIN',
          status: 'ACTIVE',
          severity: 5,
          affectsTraining: true,
          side: 'RIGHT',
        },
      ],
    },
  },
  'limited-capacity': {
    gate: {
      physicalHealth: physicalHealthData({
        conditions: [
          {
            conditionId: 'c',
            bodyRegion: 'Épaule',
            type: 'INJURY',
            status: 'ACTIVE',
            severity: 3,
            functionalCapacity: 'LIMITED',
            affectsTraining: true,
            side: 'LEFT',
          },
        ] as never,
      }),
    },
  },
  masters: { input: { profile: { birthDate: '1960-03-01' } } },
  'low-confidence': { gate: { decision: decisionState({ confidenceTier: 'LOW' } as never) } },
  'rest-only-today': {
    gate: {
      fatigueTrainingCapacity: 'REST_ONLY',
      trainingDayId: key(0),
      now: new Date(2026, 6, 20, 7),
    },
  },
  'a-race-sunday': { input: { races: [key(6)] } },
  'b-race-thursday': { input: { races: [key(3)], stepRaces: [{ date: key(3), priority: 'B' }] } },
  'c-race-wednesday': { input: { races: [key(2)], stepRaces: [{ date: key(2), priority: 'C' }] } },
  'short-days': {
    gate: {
      declaredWeek: {
        version: 1,
        targetSessionsPerWeek: null,
        availableWeekdays: [],
        days: {
          '1': { length: 'short' },
          '2': { length: 'short' },
          '3': { length: 'short' },
          '4': { length: 'short' },
          '5': { length: 'short' },
        },
      },
    },
  },
  'no-thresholds': { gate: { athleteProfile: { hasThresholds: false } } },
  'nine-sessions': { gate: { declaredSessionsPerWeek: 9 } },
  'holiday-on-a-short-day': {
    gate: {
      publicHolidays: [key(2)],
      declaredWeek: {
        version: 1,
        targetSessionsPerWeek: null,
        availableWeekdays: [],
        days: {
          '1': { length: 'short' },
          '2': { length: 'short' },
          '3': { length: 'short' },
          '4': { length: 'short' },
          '5': { length: 'short' },
        },
      },
    },
  },
};

export type Workflow = {
  id: string;
  sports: string;
  level: AthleteLevel;
  phase: PlanPhase | null;
  situation: string;
  input: WeekEngineInput;
};

function stress(load: number): GateContext['dailyTrainingStress'] {
  if (load === 0) {
    return [];
  }
  // Six training days a week, the weekly load spread evenly.
  return Array.from({ length: 56 }, (_, i) => addDays(START, -56 + i))
    .filter((date) => date.getDay() !== 5)
    .map((date) => ({ date, load: Math.round(load / 6) }));
}

export function allWorkflows(): Workflow[] {
  const workflows: Workflow[] = [];
  for (const [sports, practiced] of Object.entries(SPORT_PROFILES)) {
    for (const level of Object.keys(LEVEL_PROFILES) as AthleteLevel[]) {
      for (const phase of PHASES) {
        for (const [situation, change] of Object.entries(SITUATIONS)) {
          const profile = LEVEL_PROFILES[level];
          const gate: GateContext = {
            ...baseContext({
              now: NOW,
              trainingDayId: format(NOW, 'yyyy-MM-dd'),
              decision: decisionState(),
              practicedSports: practiced,
              dailyTrainingStress: stress(profile.load),
              declaredSessionsPerWeek: profile.sessions,
              strengthBestKg: level === 'novice' ? {} : { 'squat gobelet': 20 },
            }),
            ...change.gate,
          };
          workflows.push({
            id: `${sports}/${level}/${phase ?? 'no-phase'}/${situation}`,
            sports,
            level,
            phase,
            situation,
            input: {
              start: START,
              days: 7,
              gate,
              targetLoad: null,
              phase,
              races: [],
              history: [],
              locale: 'fr',
              ...change.input,
            },
          });
        }
      }
    }
  }
  return workflows;
}

type Judged = { workflow: Workflow; week: EngineWeek; gate: GateResult };

const endurance = (week: EngineWeek) => week.sessions.filter((s) => s.type !== 'STRENGTH');
const strength = (week: EngineWeek) => week.sessions.filter((s) => s.type === 'STRENGTH');
const isMobility = (s: EngineWeek['sessions'][number]) =>
  !!s.strengthPrescription?.sets.every((set) => set.intent === 'MOBILITY');
const HEALTH_CHECKS = new Set([
  'no-health-confirmation',
  'no-intensity-on-pain',
  'no-long-on-pain',
  'easy-is-easy',
  'warm-up-and-cool-down',
]);
const TYPES: Record<string, string[]> = {
  runner: ['RUN'],
  cyclist: ['BIKE'],
  swimmer: ['SWIM'],
  triathlete: ['RUN', 'BIKE', 'SWIM'],
  'run+bike': ['RUN', 'BIKE'],
  'run+strength': ['RUN'],
  'strength-only': [],
  'mobility-only': [],
  swimrun: ['RUN', 'SWIM'],
  'run+hike': ['RUN', 'HIKE'],
};

/** What a coach expects of a workflow's week; each returns the reason it fails, or null. */
export const EXPECTATIONS: Record<string, (j: Judged) => string | null> = {
  'a hike is easy, one a week, never before a race': ({ workflow, week }) => {
    const hikes = week.sessions.filter((s) => s.type === 'HIKE');
    if (hikes.length > 1) {
      return `${hikes.length} hikes`;
    }
    if (hikes.some((s) => s.intensity !== 'ENDURANCE')) {
      return 'a hard hike';
    }
    return hikes.length > 0 && (workflow.phase === 'TAPER' || workflow.phase === 'RACE')
      ? `a hike in ${workflow.phase}`
      : null;
  },
  'builds a week': ({ workflow, week }) => {
    const wantsEmpty = SITUATIONS[workflow.situation].empty === true;
    if (wantsEmpty) {
      return week.sessions.length === 0 ? null : 'sessions while sick';
    }
    return week.sessions.length > 0 ? null : 'no session';
  },
  'the Gate rejects nothing': ({ gate }) =>
    gate.sessions.every((s) => s.status !== 'REJECTED') ? null : 'a rejected session',
  'health comes first': (judged) => {
    const failing = COACH_CHECKS.filter(
      (check) =>
        HEALTH_CHECKS.has(check.id) &&
        check.judge({ ...judged, input: judged.workflow.input }) === 'fail',
    );
    return failing.length === 0 ? null : failing.map((check) => check.id).join(', ');
  },
  'only the sports practiced': ({ workflow, week }) =>
    endurance(week).every((s) => TYPES[workflow.sports].includes(s.type))
      ? null
      : `a ${endurance(week).find((s) => !TYPES[workflow.sports].includes(s.type))?.type}`,
  'mobility athletes get mobility': ({ workflow, week }) =>
    workflow.sports !== 'mobility-only' || week.sessions.every(isMobility)
      ? null
      : 'loaded strength',
  'strength athletes vary their sessions': ({ workflow, week }) => {
    if (workflow.sports !== 'strength-only') {
      return null;
    }
    const loaded = strength(week).filter((s) => !isMobility(s));
    const repeats = loaded.some(
      (s, i) =>
        i > 0 && s.title === loaded[i - 1].title && s.dayOffset - loaded[i - 1].dayOffset <= 1,
    );
    return repeats ? 'the same session two days running' : null;
  },
  'two strength sessions differ': ({ week }) => {
    const loaded = strength(week).filter((s) => !isMobility(s));
    return loaded.length < 2 || new Set(loaded.map((s) => s.title)).size > 1
      ? null
      : 'identical strength';
  },
  'a triathlete trains the three sports': ({ workflow, week }) => {
    const open = ['plain', 'masters', 'no-thresholds', 'low-confidence'].includes(
      workflow.situation,
    );
    if (workflow.sports !== 'triathlete' || !open || endurance(week).length < 4) {
      return null;
    }
    return new Set(endurance(week).map((s) => s.type)).size === 3 ? null : 'a sport missing';
  },
  'efforts fit the level': ({ workflow, week }) => {
    const allowed: readonly string[] = LEVEL_RULES[workflow.level].efforts;
    const wrong = week.sessions.find((s) => HARD(s.intensity) && !allowed.includes(s.intensity));
    return wrong ? `${wrong.intensity} for a ${workflow.level}` : null;
  },
  'hard sessions fit the level': ({ workflow, week }) => {
    const hard = week.sessions.filter((s) => HARD(s.intensity)).length;
    return hard <= LEVEL_RULES[workflow.level].maxHard ? null : `${hard} hard sessions`;
  },
  'doses fit the level': ({ workflow, week }) => {
    const { dose } = LEVEL_RULES[workflow.level];
    const wrong = week.sessions.find((s) => {
      const band = dose[s.intensity as keyof typeof dose];
      return band && s.endurancePrescription && workMinutes(s.endurancePrescription) > band[1];
    });
    return wrong ? `${workMinutes(wrong.endurancePrescription)} min of ${wrong.intensity}` : null;
  },
  'runs fit the level': ({ workflow, week }) => {
    const longest = Math.max(
      0,
      ...week.sessions.filter((s) => s.type === 'RUN').map((s) => s.durationMin),
    );
    return longest <= LEVEL_RULES[workflow.level].longRunMax ? null : `a ${longest} min run`;
  },
  'a high-level athlete gets quality': ({ workflow, week }) => {
    const open =
      workflow.situation === 'plain' && ['BASE', 'BUILD', 'PEAK', null].includes(workflow.phase);
    const enduranceAthlete = TYPES[workflow.sports].length > 0;
    if (!open || !enduranceAthlete || !['advanced', 'elite'].includes(workflow.level)) {
      return null;
    }
    return week.sessions.filter((s) => HARD(s.intensity)).length >= 2
      ? null
      : 'under two quality sessions';
  },
  'two sessions a day only for those who can take them': ({ workflow, week }) => {
    const byDay = new Map<number, EngineWeek['sessions']>();
    for (const s of week.sessions) {
      byDay.set(s.dayOffset, [...(byDay.get(s.dayOffset) ?? []), s]);
    }
    const doubles = [...byDay.values()].filter((day) => day.length > 1);
    if (doubles.some((day) => day.length > 2)) {
      return 'three sessions on a day';
    }
    if (doubles.some((day) => day.filter((s) => HARD(s.intensity)).length > 1)) {
      return 'two hard sessions on a day';
    }
    // The same sport twice is a runner's double: the second one is a recovery outing.
    if (
      doubles.some(
        (day) => !day[0].brick && day[0].type === day[1].type && day[1].intensity !== 'RECOVERY',
      )
    ) {
      return 'the same sport twice on a day, neither easy';
    }
    const plain = doubles.filter((day) => !day[0].brick);
    const allowed = workflow.level === 'advanced' || workflow.level === 'elite';
    return plain.length === 0 || allowed ? null : `a double for a ${workflow.level}`;
  },
  'more sessions than days become doubles': ({ workflow, week }) => {
    const able =
      ['advanced', 'elite'].includes(workflow.level) && TYPES[workflow.sports].length > 0;
    const open = ['BASE', 'BUILD', 'PEAK', null].includes(workflow.phase);
    if (workflow.situation !== 'nine-sessions' || !able || !open) {
      return null;
    }
    return week.sessions.length >= 8 ? null : `${week.sessions.length} sessions for nine asked`;
  },
  'a triathlete runs off the bike': ({ workflow, week }) => {
    const bricks = new Set(week.sessions.flatMap((s) => (s.brick ? [s.brick] : [])));
    if (workflow.sports !== 'triathlete') {
      return bricks.size === 0 ? null : 'a brick outside triathlon';
    }
    // An intermediate's small week holds a brick only when its load has room for one.
    const due =
      workflow.situation === 'plain' &&
      (workflow.level === 'advanced' || workflow.level === 'elite') &&
      (workflow.phase === 'BUILD' || workflow.phase === 'PEAK');
    if (!due) {
      return null;
    }
    const legs = week.sessions.filter((s) => s.brick);
    const ordered = legs.length === 2 && legs[0].type === 'BIKE' && legs[1].type === 'RUN';
    return ordered && legs[0].dayOffset === legs[1].dayOffset ? null : 'no bike-run brick';
  },
  'a holiday is not a working day': ({ workflow, gate }) => {
    if (workflow.situation !== 'holiday-on-a-short-day') {
      return null;
    }
    const holiday = key(2);
    const flagged = gate.sessions.some(
      (s) =>
        s.proposal.date === holiday &&
        s.findings.some((f) => f.ruleCode === 'AVAILABILITY_LONG_ON_SHORT_DAY'),
    );
    return flagged ? 'a holiday judged as a short day' : null;
  },
  'a B race is tapered into and recovered from': ({ workflow, week }) => {
    if (workflow.situation !== 'b-race-thursday') {
      return null;
    }
    const around = week.sessions.filter(
      (s) => s.dayOffset >= 1 && s.dayOffset <= 6 && s.dayOffset !== 3,
    );
    return around.every((s) => !HARD(s.intensity) && (s.dayOffset !== 2 || s.durationMin <= 45))
      ? null
      : 'intensity or volume around the B race';
  },
  'a C race is the hard session': ({ workflow, week }) => {
    if (workflow.situation !== 'c-race-wednesday') {
      return null;
    }
    const hard = week.sessions.filter((s) => HARD(s.intensity));
    return hard.length <= Math.max(0, LEVEL_RULES[workflow.level].maxHard - 1) &&
      hard.every((s) => Math.abs(s.dayOffset - 2) >= 2)
      ? null
      : 'a hard session beside or on top of the C race';
  },
};

export function judge(workflow: Workflow): { failures: string[] } {
  const week = buildWeek(workflow.input);
  const proposals: GateProposal[] = week.sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: format(addDays(workflow.input.start, s.dayOffset), 'yyyy-MM-dd'),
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
  const gate = evaluatePlan(
    {
      ...workflow.input.gate,
      planWindow: { start: workflow.input.start, days: workflow.input.days },
    },
    proposals,
  );
  const failures = Object.entries(EXPECTATIONS).flatMap(([name, expect]) => {
    const reason = expect({ workflow, week, gate });
    return reason ? [`${name}: ${reason}`] : [];
  });
  return { failures };
}
