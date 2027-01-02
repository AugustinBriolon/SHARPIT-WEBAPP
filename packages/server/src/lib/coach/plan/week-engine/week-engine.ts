import type { ActivityType, PlanPhase, SessionIntensity } from '@prisma/client';
import { differenceInCalendarDays, startOfWeek } from 'date-fns';
import type { AthleteLocale } from '@sharpit/shared/locale';
import type { GateContext, GateProposal, GateResult } from '@sharpit/app/lib/plan-gate/types';
import {
  longestOn,
  SHORT_DAY_MINUTES,
  transitionOn,
  type TransitionWindow,
} from '@sharpit/app/lib/plan-gate/transition';
import {
  heldOf,
  isFirstWeekBack,
  recentWeeks as weeksBefore,
  RETURN_SHARE,
  stressBetween,
} from '@sharpit/server/lib/plan-gate/week-loads';
import { coldStartWeeklyLoad } from '@sharpit/app/lib/plan-gate/cold-start';
import { programmeSets, withProgrammes } from './programme-sets';
import { sportZoneConflicts } from '@sharpit/app/lib/physical-health/sensitive-zones';
import { enduranceActivityTypesForPracticed } from '@sharpit/app/lib/practiced-sports/filter';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import type { TravelDiscipline } from '@sharpit/app/lib/travel-context/disciplines';
import { evaluateForConstruction } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { lighterProposal } from '@sharpit/server/lib/plan-gate/lighter-version';
import {
  RACE_WEEK_LEAST,
  WEEKLY_TARGET_TOLERANCE,
} from '@sharpit/server/lib/plan-gate/rules/weekly-load';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import { permittedDisciplines } from '@sharpit/server/lib/travel-context/session-compatibility';
import { ACWR_THRESHOLDS } from '@sharpit/server/lib/training/load/training-load';
import {
  dayKeyOf,
  GATE_LOAD_LOOKBACK_DAYS,
  trainingLoadAt,
  weekKeyOf,
} from '@sharpit/server/lib/plan-gate/week-key';
import {
  longWithRaceEffort,
  enduranceSession,
  reminderSession,
  runWalkSession,
  swimBoutsSession,
  mobilitySession,
  prescriptionLoad,
  repeatLabel,
  strengthLoad,
  strengthMinutes,
  minutesForWork,
  longShareCap,
  type MobilityFocus,
  type StrengthFocus,
  type Effort,
  type EnduranceType,
  type EnginePrescription,
  type EngineStrengthSet,
} from './session-library';
import { effortFor, type AthleteLevel } from './coach-knowledge';
import {
  moreWorkRationale,
  raceWeekCopy,
  longRaceRationale,
  easyAloneCopy,
  usualPaceCopy,
  runWalkTitle,
  swimBoutsTitle,
  extraCopy,
  sessionRationale,
  sessionTitle,
  weekSummary,
  type SessionRole,
  sparedAdvice,
} from './week-engine-copy';
import {
  freeIntervals,
  longestFree,
  readPreferences,
  startTimeFor,
  type Preferences,
} from './week-preferences';
import { subsets, weekCost, type WeekWish } from './week-search';
import { raceWeek, type RaceWeekSession } from './race-week';
import { solveWeek, type DayOption, type Job } from './week-solver';
import type { Clock, RoughDay, UsualStarts } from './week-conditions';
import { startsFor } from './week-conditions';
import { effortBias, type FeltEffort } from './felt-effort';
import { buildStrengthSession, type StrengthAthlete } from './strength-builder';
import { strengthDose } from './strength-dose';
import { movementKey, strengthLog } from './strength-progression';
import type { EquipmentItemId } from '@sharpit/app/lib/equipment/catalog';
import { strengthGearOf } from '@sharpit/app/lib/exercises/library';
import type { LiftDay } from '@sharpit/server/lib/strength/exercise-history';
import {
  hillSprintSession,
  sprintCount,
  sprintsEarned,
  withStrides,
  type SpeedAsk,
} from './sprints';
import { paceLabel, type SportHistories } from './sport-history';
import type { TrainingBackground } from '@sharpit/app/lib/training-background/types';

/**
 * The week engine (ADR-201): a generated week built by rules, not written by a model. It reads
 * what the Gate reads — the athlete's declared days, windows, status, load and plan — and places
 * two or three key sessions, the long one, the strength dose and easy volume around them. Every
 * session is put through the Gate while it is built: a rejected one becomes its lighter version
 * or leaves, so what comes out has no session the Gate rejects.
 */

export type EngineHistoryEntry = {
  /** yyyy-MM-dd */
  date: string;
  type: ActivityType;
  intensity: SessionIntensity | null;
  completed: boolean;
};

export type WeekEngineInput = {
  /** Local midnight of the first day. */
  start: Date;
  days: number;
  gate: GateContext;
  /** The load asked for the week (request, trip-adjusted), before the plan's own target. */
  targetLoad: number | null;
  phase: PlanPhase | null;
  /** yyyy-MM-dd of each race. */
  races: readonly string[];
  /**
   * The races among `races` that are steps toward the season's goal (ADR-207): a B race takes a
   * short taper and recovery days, a C race counts as the week's hard session.
   */
  stepRaces?: readonly { date: string; priority: 'B' | 'C' }[];
  /** Past planned sessions, for the sports the athlete keeps. */
  history: readonly EngineHistoryEntry[];
  locale: AthleteLocale;
  /** What the athlete told SharpIt about themselves; absent, the week reads the Gate alone. */
  profile?: EngineProfile;
  /** The sessions an adjustment starts from: the week stays near them unless moving is worth it. */
  inPlace?: readonly { date: string; type: ActivityType | string }[];
  /** What the days themselves say: the usual hour, the nights, the sky (ADR-240). */
  conditions?: {
    usual: UsualStarts;
    /** Absent, today is read as a whole day. */
    clock?: Clock | null;
    shortOfSleep: boolean;
    rough: readonly RoughDay[];
  };
};

/** The athlete's own settings the week answers to, beyond what the Gate reads. */
export type EngineProfile = {
  /** yyyy-MM-dd */
  birthDate?: string | null;
  /** Where strength happens and what the athlete owns (`AthleteProfile.equipment`). */
  strengthVenue?: 'gym' | 'home' | 'both' | 'bodyweight' | null;
  ownedEquipment?: readonly EquipmentItemId[];
  maxDumbbellKg?: number;
  /** Stretching has its own evenings (ADR-268). */
  stretchesApart?: boolean;
  /** What was lifted, day by day: the next loads start from it (ADR-233). */
  liftDays?: readonly LiftDay[];
  /** Thresholds known per sport: without one, the hard work stays at an effort felt, not measured. */
  thresholds?: { run: boolean; bike: boolean; swim: boolean };
  defaultPoolLengthM?: number | null;
  /** Minutes after midnight the athlete aims to be in bed. */
  bedtimeMin?: number | null;
  /** The race the season aims at. */
  goal?: {
    /** yyyy-MM-dd */
    date: string | null;
    discipline: 'RUN' | 'TRAIL' | 'BIKE' | 'SWIM' | 'TRIATHLON' | 'DUATHLON' | 'SWIMRUN' | null;
    runM?: number | null;
    bikeM?: number | null;
    swimM?: number | null;
  } | null;
  /** The sport of the figure aimed at (a time, an FTP, a lift), when there is one. */
  figureSport?: 'RUN' | 'BIKE' | 'SWIM' | 'STRENGTH' | null;
  /** What the athlete typed for this week. */
  focus?: string | null;
  /** Each endurance sport's history, recorded or declared (ADR-217, ADR-218). */
  histories?: SportHistories;
  /** The hard sessions of the last six weeks, as they felt. */
  feltEfforts?: readonly FeltEffort[];
  /** Sprints or strides, only when asked for (ADR-234). */
  speed?: SpeedAsk | null;
  /** What the athlete said of their practice (ADR-218), for the level when nothing was recorded. */
  background?: TrainingBackground | null;
};

export type EngineSession = {
  dayOffset: number;
  /** HH:mm inside the athlete's slot and outside their calendar, or null with neither. */
  startTime: string | null;
  type: EnduranceType | 'STRENGTH' | 'HIKE';
  intensity: SessionIntensity;
  title: string;
  durationMin: number;
  load: number;
  rationale: string;
  endurancePrescription?: EnginePrescription;
  strengthPrescription?: { sets: EngineStrengthSet[] };
  /** The brick this session is a leg of: the legs of one share it. */
  brick?: string;
};

export type EngineWeek = {
  summary: string;
  sessions: EngineSession[];
  /** The load the week was sized for, before the Gate. */
  targetLoad: number;
};

type Usable = ActivityType | 'MOBILITY';

type Day = {
  offset: number;
  date: string;
  weekday: number;
  usable: Set<Usable>;
  /** No trip narrows the day's sports and no declared plan keeps it for some: a hike may go. */
  anySport: boolean;
  hardOk: boolean;
  /** The day after a long outing already planned: intensity goes elsewhere when it can. */
  tired: boolean;
  /** Short and easy only: a reduced window, or the days before a race. */
  reduced: boolean;
  /** The race or the illness this day still recovers from (ADR-250). */
  transition: TransitionWindow | null;
  length: 'short' | 'long' | null;
  prefers: readonly string[];
  /** Free stretches of the day (slots, hours, calendar), in minutes; null when it sets none. */
  free: ReturnType<typeof freeIntervals>;
  maxMinutes: number | null;
};

type Slot = {
  day: Day;
  role: SessionRole;
  type: ActivityType;
  intensity: Effort;
  best: boolean;
  /** The longest this session should run, for the race it prepares. */
  cap?: number | null;
  /** Which strength or mobility session of the rotation this is. */
  focus?: StrengthFocus | MobilityFocus;
  /** Strength on the eve of a hard or long session: nothing for the legs. */
  sparesLegs?: boolean;
  /** The shortest this session runs: the reference floor, scaled down for a lighter level. */
  floor?: number;
  /** The brick this slot is a leg of; the run leg starts as the ride ends. */
  brick?: string;
  /** What this slot is beside the day's first session: a brick's run, or a second session. */
  extra?: 'brick-run' | 'double';
};

/** What each day of a week holds, as the solver chose it. */
type Arrangement = ReadonlyMap<number, { job: Job; type: ActivityType }>;

/** The engine's input with the athlete's settings read once. */
type Engine = WeekEngineInput & {
  prefs: Preferences;
  /** The Gate's context for this window, built once so what it reads is read once. */
  planned: GateContext;
  /** The arrangement being tried; absent, the engine lays the week by its own order. */
  arrangement?: Arrangement;
  /** What one arrangement worked out and the next asks again: pure results, by their arguments. */
  memo: Map<string, unknown>;
};

function remembered<T>(memo: Map<string, unknown>, key: string, work: () => T): T {
  const known = memo.get(key);
  if (known !== undefined) {
    return known as T;
  }
  const result = work();
  memo.set(key, result);
  return result;
}

const WEEK_OPTS = { weekStartsOn: 1 as const };
const MAX_HARD_PER_WEEK = 3;
const PHASE_LOAD: Record<PlanPhase, number> = {
  BASE: 1,
  BUILD: 1.08,
  PEAK: 1,
  TAPER: 0.6,
  RACE: 0.5,
};
const LIGHT_PHASES = new Set<PlanPhase>(['TAPER', 'RACE']);
const HARD_BY_PHASE: Record<PlanPhase | 'NONE', Effort[]> = {
  // Far from a race the efforts take turns, short hard repeats among them (ADR-228).
  BASE: ['VO2MAX', 'TEMPO', 'THRESHOLD'],
  BUILD: ['THRESHOLD', 'VO2MAX'],
  PEAK: ['VO2MAX', 'THRESHOLD'],
  TAPER: ['THRESHOLD'],
  RACE: ['THRESHOLD'],
  NONE: ['THRESHOLD', 'TEMPO'],
};
/** The same for a race held at tempo: its own effort takes over as it comes (ADR-229). */
const HARD_FOR_HELD_RACE: Partial<Record<PlanPhase, Effort[]>> = {
  BUILD: ['THRESHOLD', 'TEMPO', 'VO2MAX'],
  PEAK: ['TEMPO', 'THRESHOLD', 'TEMPO'],
  TAPER: ['TEMPO'],
};

function hardEffortsOf(input: Engine): Effort[] {
  // Back from an absence: tempo at most, the harder work once the volume is back.
  if (isBack(input)) {
    return ['TEMPO'];
  }
  const held = input.phase && input.prefs.heldRace ? HARD_FOR_HELD_RACE[input.phase] : undefined;
  return held ?? HARD_BY_PHASE[input.phase ?? 'NONE'];
}

const ROLE_WEIGHT: Record<SessionRole, number> = {
  long: 1.8,
  hard: 1.3,
  easy: 1,
  recovery: 0.6,
  strength: 0,
  mobility: 0,
};
/** Minutes bounds per sport and role, before a day's own limits. */
const BOUNDS: Record<
  EnduranceType,
  Record<'recovery' | 'easy' | 'hard' | 'long', [number, number]>
> = {
  RUN: { recovery: [20, 40], easy: [30, 70], hard: [40, 90], long: [60, 150] },
  BIKE: { recovery: [30, 60], easy: [45, 120], hard: [50, 120], long: [90, 300] },
  SWIM: { recovery: [25, 45], easy: [30, 60], hard: [35, 75], long: [45, 75] },
};
/** No single session carries more of the week than this. */
const ROLE_CAP: Partial<Record<SessionRole, number>> = { long: 0.32, hard: 0.22 };
const SHORT_DAY_MAX = 60;
const HARD_SESSION_MIN = 40;
/** The longest session in a sport that loads an active pain (ADR-205). */
export const PAIN_SESSION_MAX = 75;
/** About the least an endurance session at its shortest carries. */
const MIN_SESSION_LOAD = 28;
/** Past this load a session on average, a week holds one session more than the rhythm kept. */
const COMFORTABLE_SESSION_LOAD = 60;
const REDUCED_DAY_MAX = SHORT_DAY_MINUTES;
/** From this many minutes, a ride or a run is still in the legs the next day. */
const LONG_TIRES_FROM = 90;
const GATE_PASSES = 32;

const dayKey = dayKeyOf;

/** date-fns `addDays` without its argument handling: the same local time, `days` later. */
function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}
const weekKey = weekKeyOf;
const weekIndexOf = (start: Date) => Math.floor(start.getTime() / (7 * 86_400_000));
const isEndurance = (type: Usable): type is EnduranceType =>
  type === 'RUN' || type === 'BIKE' || type === 'SWIM';
const round5 = (minutes: number) => Math.max(5, Math.round(minutes / 5) * 5);

/**
 * The load history the Gate and the engine can read for this window: the oldest look-back is the
 * chronic load (42 days) of a Monday up to a week before the start. Two years of history read on
 * every pass cost half the engine's time for days nothing reads (ADR-203).
 */
export const LOAD_LOOKBACK_DAYS = GATE_LOAD_LOOKBACK_DAYS;

export function trimmedStress(
  stress: GateContext['dailyTrainingStress'],
  start: Date,
  days: number,
): GateContext['dailyTrainingStress'] {
  const from = addDays(start, -LOAD_LOOKBACK_DAYS).getTime();
  const to = addDays(start, days + 1).getTime();
  return stress.filter((entry) => {
    const time = entry.date instanceof Date ? entry.date.getTime() : Date.parse(entry.date);
    return time >= from && time < to;
  });
}

export function buildWeek(full: WeekEngineInput): EngineWeek {
  const asked = {
    ...full,
    gate: {
      ...full.gate,
      dailyTrainingStress: trimmedStress(full.gate.dailyTrainingStress, full.start, full.days),
    },
  };
  const read = readPreferences(asked);
  const weekIndex = weekIndexOf(asked.start);
  // Long repeats one fortnight, short ones the next: the same effort, another session.
  const prefs = { ...read, rules: { ...read.rules, shortRepeats: weekIndex % 2 === 0 } };
  const input: Engine = {
    ...asked,
    prefs,
    memo: new Map(),
    planned: { ...asked.gate, planWindow: { start: asked.start, days: asked.days } },
    phase: sharpenedForStep(
      asked,
      asked.phase ??
        // Unsaid, the phase is the macro-plan's for this week.
        asked.gate.planWeeks.find((week) => weekKey(week.weekStart) === weekKey(asked.start))
          ?.phase ??
        // Else the race's: ten days out is a taper, whether or not a macro-plan says so.
        prefs.goalPhase,
    ),
  };
  const endurance = enduranceActivityTypesForPracticed(input.gate.practicedSports)
    .filter(isEndurance)
    .filter((sport) => !prefs.focus.none.has(sport));
  const days = openDays(input, endurance);
  const plan = weekDose(input, days.length, endurance.length > 0);
  const raceDay = goalRaceIn(input, endurance);
  if (raceDay !== null) {
    return aroundRace(full, input, raceDay, raceWeekSettled(input, days, plan, endurance, raceDay));
  }
  const { arrangement, dose } = bestArrangement(input, days, plan, endurance);
  return weekOf(input, plan, finished({ ...input, arrangement }, days, dose, endurance));
}

/** One whole week, laid out and sized; the Gate has not read it. */
function laid(
  input: Engine,
  days: readonly Day[],
  plan: Dose,
  endurance: readonly EnduranceType[],
): Built[] {
  return sizeSessions(input, placeSlots(input, days, plan, endurance), plan.target);
}

/** The week chosen, with the hike and the speed work that come on top of it. */
function finished(
  input: Engine,
  days: readonly Day[],
  plan: Dose,
  endurance: readonly EnduranceType[],
): Built[] {
  const slots = placeSlots(input, days, plan, endurance);
  // The hike's load is set aside first: it comes on top of a week sized without it.
  const hike = hikeOf(input, days, slots);
  const plain = () => settleWithGate(input, sizeSessions(input, slots, plan.target));
  const hiked = hike
    ? withAHike(
        input,
        hike,
        settleWithGate(
          input,
          sizeSessions(input, slots, plan.target - hikeLoad(hike.minutes), hike.minutes),
        ),
      )
    : null;
  // A hike the Gate would not take leaves the week as it is without one: its load is not lost.
  const sessions = hiked?.some((b) => b.session.type === 'HIKE') ? hiked : plain();
  return withSpeedWork(input, plan.light, sessions);
}

// ── Race week ─────────────────────────────────────────────────────────────────

/** How far ahead of the race the pattern reaches; the days before are still the taper's. */
const RACE_WEEK_DAYS = 6;

/** The window's day of the season's own race, when the pattern applies: a sport of it is trained. */
function goalRaceIn(input: Engine, endurance: readonly EnduranceType[]): number | null {
  const date = input.profile?.goal?.date;
  const isStep = input.stepRaces?.some((step) => step.date === date);
  if (!date || isStep || !input.races.includes(date)) {
    return null;
  }
  const offset = differenceInCalendarDays(new Date(`${date}T00:00:00`), input.start);
  const isIn = offset > 0 && offset < input.days;
  return isIn && endurance.some((type) => input.prefs.raceSports.includes(type)) ? offset : null;
}

/** Already fitted to its load: the Gate judges the sessions, and takes none away for the total. */
function raceWeekSettled(
  input: Engine,
  open: readonly Day[],
  dose: Dose,
  endurance: readonly EnduranceType[],
  raceDay: number,
): EngineWeek {
  const planned = {
    ...input.planned,
    planWeeks: [],
    dailyTrainingStress: [],
    declaredSessionsPerWeek: undefined,
  };
  const built = settleWithGate(
    { ...input, planned },
    raceWeekBuilt(input, open, dose, endurance, raceDay),
  );
  return weekOf(input, { ...dose, target: loadOf(built), light: true }, built);
}

/** The days of the window the pattern does not cover are weeks like others: before it, and after. */
function aroundRace(
  full: WeekEngineInput,
  input: Engine,
  raceDay: number,
  week: EngineWeek,
): EngineWeek {
  const lead = raceDay - RACE_WEEK_DAYS;
  const rest = input.days - raceDay - 1;
  // The race's reminders are planned already for the days around them: a calendar week counts both.
  const reminders = week.sessions.map((session, index) => ({
    id: `race-week-${index}`,
    date: addDays(input.start, session.dayOffset),
    type: session.type,
    intensity: session.intensity,
    completed: false,
    load: session.load,
    durationMin: session.durationMin,
  }));
  const gate = {
    ...full.gate,
    existingSessions: [...full.gate.existingSessions, ...reminders],
  };
  // Each part answers for its own sessions in place, not for those of the others.
  const part = (from: number, days: number) => {
    if (days <= 0) {
      return null;
    }
    const start = addDays(input.start, from);
    const [first, last] = [dayKey(start), dayKey(addDays(start, days - 1))];
    const inPlace = full.inPlace?.filter(({ date }) => date >= first && date <= last);
    return buildWeek({ ...full, gate, start, days, ...(inPlace ? { inPlace } : {}) });
  };
  const before = part(0, lead);
  const after = part(raceDay + 1, rest);
  const sessions = [
    ...(before?.sessions ?? []),
    ...week.sessions,
    ...(after?.sessions ?? []).map((session) => ({
      ...session,
      dayOffset: session.dayOffset + raceDay + 1,
      ...(session.brick ? { brick: `${session.brick}-after` } : {}),
    })),
  ];
  const isKey = ({ intensity }: EngineSession) => PLAN_GATE_HIGH_INTENSITY.has(intensity);
  return {
    sessions,
    summary: weekSummary({
      locale: input.locale,
      phase: input.phase,
      sessions: sessions.length,
      keys: sessions.filter(isKey).length,
      load: sessions.reduce((sum, session) => sum + session.load, 0),
      light: true,
    }),
    targetLoad: (before?.targetLoad ?? 0) + week.targetLoad + (after?.targetLoad ?? 0),
  };
}

function raceWeekBuilt(
  input: Engine,
  open: readonly Day[],
  dose: Dose,
  endurance: readonly EnduranceType[],
  raceDay: number,
): Built[] {
  const { prefs } = input;
  const raceSports = endurance.filter(
    (type) => prefs.raceSports.includes(type) && !zoneLoaded(prefs, type),
  );
  const first = dayKey(addDays(input.start, Math.max(0, raceDay - RACE_WEEK_DAYS)));
  const race = dayKey(addDays(input.start, raceDay));
  const held = input.gate.existingSessions
    .filter(({ date }) => dayKey(date) >= first && dayKey(date) < race)
    .map(({ type }) => type)
    .filter(isEndurance);
  const byOffset = new Map(open.map((day) => [day.offset, day]));
  const pattern = raceWeek({
    days: open
      .filter(({ offset }) => offset < raceDay && raceDay - offset <= RACE_WEEK_DAYS)
      .map((day) => ({
        offset: day.offset,
        before: raceDay - day.offset,
        sports: raceSports.filter((type) => day.usable.has(type)),
        mobility: day.usable.has('MOBILITY') || day.usable.has('STRENGTH'),
      })),
    raceSports,
    held,
    sessions: dose.sessions,
    bricks: !input.inPlace,
  });
  const isEve = ({ offset }: RaceWeekSession) => offset === raceDay - 1;
  const write = (session: RaceWeekSession, scale: number) => {
    const day = byOffset.get(session.offset)!;
    if (session.type === 'MOBILITY') {
      const slot: Slot = {
        day,
        role: 'mobility',
        type: 'STRENGTH',
        intensity: 'RECOVERY',
        best: false,
        focus: 'hips',
      };
      return strengthBuilt(input, slot, 'mobility');
    }
    const minutes = isEve(session)
      ? session.minutes
      : Math.max(Math.min(20, session.minutes), round5(session.minutes * scale));
    return reminderBuilt(input, day, { ...session, minutes }, raceDay - session.offset);
  };
  const moving = pattern.filter(({ type }) => type !== 'MOBILITY');
  const reminders = raceSports.length > 1 ? moving.filter((session) => !isEve(session)) : moving;
  // Over the week's load, the sessions shorten, then the extras leave; a sport of the race never.
  const ways: [readonly RaceWeekSession[], number][] = [
    [pattern, 1],
    [pattern, 0.8],
    [moving, 0.8],
    [moving, 0.6],
    [reminders, 0.6],
  ];
  const most = Math.max(dose.target * WEEKLY_TARGET_TOLERANCE, RACE_WEEK_LEAST);
  const written = ways.map(([sessions, scale]) => sessions.map((one) => write(one, scale)));
  return written.find((week) => loadOf(week) <= most) ?? written.at(-1)!;
}

type RaceWeekReminder = Exclude<RaceWeekSession, { type: 'MOBILITY' }>;

function reminderBuilt(input: Engine, day: Day, session: RaceWeekReminder, before: number): Built {
  const { prefs } = input;
  const { type } = session;
  const isBrick = before === 1 && prefs.raceSports.length > 1 && !input.inPlace;
  const slot: Slot = {
    day,
    role: 'easy',
    type,
    intensity: 'ENDURANCE',
    best: false,
    floor: Math.min(15, session.minutes),
    ...(isBrick ? { brick: `brick-${day.offset}` } : {}),
    ...(session.offTheBike ? { extra: 'brick-run' as const } : {}),
  };
  const cap = levelCap(prefs, slot);
  const minutes = Math.min(session.minutes, boundsOf({ ...slot, cap })[1]);
  const built = enduranceBuilt(input, { ...slot, cap }, minutes);
  // Not on legs that run by bouts, nor in a session cut too short to hold them.
  const isHeld = !boutOf(prefs, type) && minutes >= 25 && prefs.capacity === 'FULL';
  const touches = isHeld && !input.gate.medicalClearanceOwed && day.hardOk ? session.touches : null;
  const effort = prefs.heldRace || !prefs.measured(type) ? 'TEMPO' : 'THRESHOLD';
  const prescription = touches && reminderSession(type, minutes, touches, effort);
  const copy = raceWeekCopy(input.locale, {
    type,
    blocks: prescription ? repeatLabel(prescription) : null,
    isEve: before === 1,
  });
  return {
    ...built,
    session: {
      ...built.session,
      ...copy,
      ...(prescription
        ? {
            load: prescriptionLoad(prescription),
            endurancePrescription: { ...built.session.endurancePrescription, ...prescription },
          }
        : {}),
    },
  };
}

// ── Search ────────────────────────────────────────────────────────────────────

/** Under this share of its load, a week is worth one session more. */
const LOADED_FROM = 0.9;
/** A gain this small is a tie, and the engine's own order wins it: a week must not flicker. */
const WORTH_CHANGING = 1.2;

/** Share of the longest easy outing a better placed week may not go under. */
const LONG_KEPT = 0.8;

const loadOf = (week: readonly Built[]) => week.reduce((sum, b) => sum + b.session.load, 0);

/** The best weeks the solver hands over, to be written out in full and read by the Gate. */
const WRITTEN = 8;

const NONE: ReadonlySet<string> = new Set();

/** Everything each day may hold: the rules the engine never leaves to the score. */
function spaceOf(
  input: Engine,
  open: readonly Day[],
  dose: Dose,
  endurance: readonly EnduranceType[],
) {
  const { prefs } = input;
  const wantsLong = dose.sessions - dose.hard - dose.strength >= 1;
  const effort = hardEffortsOf(input)[weekIndexOf(input.start) % hardEffortsOf(input).length];
  const rate = (type: EnduranceType, intensity: Effort) =>
    remembered(
      input.memo,
      `rate:${type}:${intensity}`,
      () => prescriptionLoad(enduranceSession(type, 60, intensity, prefs.rules)) / 60,
    );
  const sizeOf = (day: Day, type: EnduranceType, role: SessionRole, intensity: Effort) => {
    const slot = { day, role, type, intensity, best: false, cap: longCapOf(prefs, type, role) };
    const cap = levelCap(prefs, slot);
    const [min, max] = boundsOf({ ...slot, cap, floor: levelFloor(prefs, { ...slot, cap }) });
    return { min, max, rate: rate(type, intensity), weight: ROLE_WEIGHT[role] };
  };
  const strength = (day: Day, job: 'strength' | 'mobility'): DayOption => {
    const load = strengthLoad(45) * (job === 'strength' ? 1 : 0.5);
    const { offset } = day;
    return { offset, job, type: 'STRENGTH', min: 45, max: 45, rate: load / 45, weight: 0 };
  };
  const days = open.map((day): DayOption[] => {
    const { offset } = day;
    const fit = fitOf(prefs, day, endurance);
    const isLong = !day.reduced && day.length !== 'short';
    const moving = fit.flatMap((type): DayOption[] => {
      const isSore = zoneLoaded(prefs, type);
      const isHard = day.hardOk && !isSore && prefs.histories[type]?.regular !== false;
      return [
        {
          offset,
          job: 'easy',
          type,
          ...sizeOf(day, type, 'easy', 'ENDURANCE'),
          after: {
            offset,
            job: 'easy',
            type,
            ...sizeOf(day, type, 'recovery', 'RECOVERY'),
          },
        },
        ...(isLong && !isSore
          ? [{ offset, job: 'long' as const, type, ...sizeOf(day, type, 'long', 'ENDURANCE') }]
          : []),
        ...(isHard
          ? [{ offset, job: 'hard' as const, type, ...sizeOf(day, type, 'hard', effort) }]
          : []),
      ];
    });
    return [
      ...moving,
      ...(day.usable.has('STRENGTH') ? [strength(day, 'strength')] : []),
      ...(fit.length === 0 && (day.usable.has('STRENGTH') || day.usable.has('MOBILITY'))
        ? [strength(day, 'mobility')]
        : []),
    ];
  });
  // A long outing is one only from its sport's floor (ADR-212), when a day of the week can hold it.
  const isTrulyLong = ({ job, type, max }: DayOption) =>
    job === 'long' && max >= BOUNDS[type as EnduranceType].long[0];
  const hasTrulyLong = days.flat().some(isTrulyLong);
  const held = days
    .map((options) =>
      options
        .filter((option) => option.job !== 'long' || !hasTrulyLong || isTrulyLong(option))
        .map((option) =>
          isTrulyLong(option)
            ? { ...option, min: Math.max(option.min, BOUNDS[option.type as EnduranceType].long[0]) }
            : option,
        ),
    )
    .filter((options) => options.length > 0);
  const lifting = open.filter((day) => day.usable.has('STRENGTH')).length;
  return {
    days: held,
    sessions: Math.min(dose.sessions, held.length),
    hard: dose.hard,
    strength: Math.min(dose.strength, lifting),
    long: wantsLong ? 1 : 0,
    target: dose.target,
  };
}

type Chosen = { arrangement?: Arrangement; dose: Dose };

/**
 * The best week there is for this athlete (ADR-240): the solver goes through every week the rules
 * allow, the cheapest are written in full, and the Gate reads the best of them. The engine's own
 * order wins the ties.
 */
function bestArrangement(
  input: Engine,
  open: readonly Day[],
  plan: Dose,
  endurance: readonly EnduranceType[],
): Chosen {
  if (open.length < 2 || plan.sessions === 0) {
    return { dose: plan };
  }
  const first = settleWithGate(input, laid(input, open, plan, endurance));
  const wish = wishOf(input, open, plan, endurance);
  const found = searched(input, open, plan, endurance, { first, wish });
  // The Gate takes the intensity off every week: the best one is made without it, not stripped.
  const isStripped = found.hardKept < plan.hard && found.hardLaid > found.hardKept;
  const { chosen } = isStripped
    ? searched(input, open, { ...plan, hard: found.hardKept }, endurance, {
        first,
        wish: { ...wish, hard: found.hardKept },
      })
    : found;
  return chosen ?? { dose: plan };
}

const hardIn = (week: readonly Built[]) => week.filter((b) => scored(b).isHard).length;

function searched(
  input: Engine,
  open: readonly Day[],
  plan: Dose,
  endurance: readonly EnduranceType[],
  { first, wish }: { first: readonly Built[]; wish: WeekWish },
): { chosen: Chosen | null; hardLaid: number; hardKept: number } {
  const costOf = (week: readonly Built[]) =>
    week.length > 0 ? weekCost(week.map(scored), wish) : Infinity;
  const shortlist = solvedWeeks(input, open, plan, endurance, { first, wish });
  const isFair = fairBeside(first, wish);
  const settled = shortlist.map(({ arrangement, dose, week }) => ({
    arrangement,
    dose,
    week: settleWithGate({ ...input, arrangement }, week),
  }));
  const { chosen } = settled.reduce<{ chosen: Chosen | null; cost: number }>(
    (best, { arrangement, dose, week }) => {
      const cost = isFair(week) ? costOf(week) : Infinity;
      return cost < best.cost ? { chosen: { arrangement, dose }, cost } : best;
    },
    { chosen: null, cost: costOf(first) - WORTH_CHANGING },
  );
  return {
    chosen,
    hardLaid: Math.max(0, ...shortlist.map(({ week }) => hardIn(week))),
    hardKept: Math.max(0, hardIn(first), ...settled.map(({ week }) => hardIn(week))),
  };
}

/** The solver's weeks written out in full, best first, each once. */
function solvedWeeks(
  input: Engine,
  open: readonly Day[],
  plan: Dose,
  endurance: readonly EnduranceType[],
  { first, wish }: { first: readonly Built[]; wish: WeekWish },
) {
  const isShort = loadOf(first) < wish.targetLoad * LOADED_FROM;
  // A day without training stays, whatever the load asks.
  const most = isShort && plan.mayGrow ? Math.min(plan.room, open.length) : plan.sessions;
  const target = Math.min(plan.target, Math.max(Math.round(wish.targetLoad), loadOf(first)));
  // Whatever is in place, the same weeks go to the Gate: a plan the engine wrote stays its best.
  const spaces = Array.from({ length: most - plan.sessions + 1 }, (_, i) => {
    const dose = { ...resized(input, plan, plan.sessions + i, endurance.length > 0), target };
    const free = { ...wish, hard: dose.hard, inPlace: NONE };
    return { dose, wish: free, space: spaceOf(input, open, dose, endurance) };
  });
  const solved = solveWeek(spaces, WRITTEN);
  const ways = solved.weeks.map(({ options, space }) => {
    const { dose, wish: free } = spaces.find((other) => other.space === space)!;
    const arrangement: Arrangement = new Map(
      options.map(({ offset, job, type }) => [offset, { job, type: type as ActivityType }]),
    );
    const week = laid({ ...input, arrangement }, open, dose, endurance);
    return { arrangement, dose, week, cost: weekCost(week.map(scored), free) };
  });
  const written = new Set<string>();
  return ways
    .sort((a, b) => a.cost - b.cost)
    .filter(({ week }) => {
      const key = week
        .map(({ session: s }) => `${s.dayOffset}${s.type}${s.intensity}${s.durationMin}`)
        .join();
      return !written.has(key) && written.add(key);
    });
}

/**
 * Better placed is not worth trained less, unless it gives a sport of the race its place back, or
 * for a little less the long outing the engine had found no day for; nor
 * a climb the engine alone would not have asked, nor a long outing cut short.
 */
function fairBeside(first: readonly Built[], wish: WeekWish) {
  const sportsIn = (week: readonly Built[]) =>
    wish.raceSports.filter((sport) => week.some((b) => b.session.type === sport)).length;
  const useful = (week: readonly Built[]) => Math.min(wish.targetLoad, loadOf(week));
  const longest = (week: readonly Built[]) =>
    Math.max(
      0,
      ...week
        .filter((b) => isEndurance(b.session.type) && !scored(b).isHard)
        .map((b) => b.session.durationMin),
    );
  const hasLong = (week: readonly Built[]) => week.some((b) => b.role === 'long');
  const ceiling = Math.max(wish.targetLoad, loadOf(first));
  // A first week over its load has a long outing over its length.
  const kept = LONG_KEPT * Math.min(1, wish.targetLoad / Math.max(1, loadOf(first)));
  return (week: readonly Built[]) =>
    loadOf(week) <= ceiling &&
    // A sport of the race the engine found a day for is never traded for load (ADR-251).
    sportsIn(week) >= sportsIn(first) &&
    longest(week) >= longest(first) * kept &&
    (useful(week) >= useful(first) ||
      sportsIn(week) > sportsIn(first) ||
      (hasLong(week) && !hasLong(first) && useful(week) >= useful(first) * LOADED_FROM));
}

/** The week's dose for another count of sessions: the same load, the quality that count can hold. */
function resized(input: Engine, plan: Dose, sessions: number, hasEndurance: boolean): Dose {
  return sessions === plan.sessions
    ? plan
    : {
        ...plan,
        sessions,
        hard:
          hasEndurance && plan.hard > 0
            ? hardCount(input, sessions, plan.light, plan.hardAlready)
            : 0,
        strength: strengthCount(input, sessions, plan.light, hasEndurance),
      };
}

const scored = ({ role, slot, session }: Built) => ({
  offset: session.dayOffset,
  type: session.type,
  role,
  isHard: PLAN_GATE_HIGH_INTENSITY.has(session.intensity),
  minutes: session.durationMin,
  load: session.load,
  focus: slot.focus ?? null,
  // Its hour comes with the Gate: until then, a day whose stretches hold it is enough.
  isTimed:
    session.startTime !== null ||
    slot.day.maxMinutes === null ||
    session.durationMin <= slot.day.maxMinutes,
});

/** Endurance time a race of several sports asks of each, before its own distances speak. */
const MULTISPORT_SHARE: Record<EnduranceType, number> = { BIKE: 0.5, RUN: 0.3, SWIM: 0.2 };
/** Past sessions from which the days an athlete keeps speak for themselves. */
const KNOWN_FROM = 12;
/** How much surer than the weekend a weekday is, to take the long outing from it. */
const CLEARLY_KEPT = 0.1;
/** Sessions seen on a weekday before it says as much as the athlete's average. */
const WEEKDAY_PRIOR = 4;

/** How far past the best of the last six weeks a season may ask, in one week. */
const SEASON_STEP = 1.3;

/**
 * The load the search may reach. The engine alone fell short of its own figure and never met this;
 * a search that finds the load must know where to stop. With a season, a third over the best week
 * of the last six: its target is a hope when the athlete could not train. Without one, a tenth over
 * what was carried, and less than last week after three that rose (ADR-205).
 */
function risingCeiling(input: Engine): number {
  const { gate, start, targetLoad } = input;
  if (targetLoad !== null || input.days !== 7) {
    return Infinity;
  }
  const weeks = recentWeeks(input);
  // An athlete who has just started has no four weeks: the empty ones before would halve the second.
  const lived = weeks.slice(
    Math.max(
      2,
      weeks.findIndex((load) => load > 0),
    ),
  );
  const chronic = lived.reduce((sum, load) => sum + load, 0) / Math.max(1, lived.length);
  if (gate.planWeeks.some((week) => weekKey(week.weekStart) === weekKey(start))) {
    const best = Math.max(...weeks) * SEASON_STEP;
    const borne = chronic * ACWR_THRESHOLDS.OVERLOAD_HIGH;
    return best > 0 ? Math.min(best, borne > 0 ? borne : Infinity) : Infinity;
  }
  const [third, second, last] = weeks.slice(-3);
  const isRising = third > 0 && second > third * 1.05 && last > second * 1.05;
  const ceiling = isRising ? last * 0.85 : Infinity;
  return chronic >= 100 ? Math.min(ceiling, chronic * 1.1 + 30) : ceiling;
}

/** The heaviest of the last seven days when it stands out, as an offset before the week. */
function lastLongOf(input: Engine): number | null {
  const { start } = input;
  const week = stressBetween(input.gate, addDays(start, -7), start).filter(
    (entry) => (entry.load ?? 0) > 0,
  );
  const mean = week.reduce((sum, entry) => sum + (entry.load ?? 0), 0) / Math.max(1, week.length);
  const [top] = [...week].sort((a, b) => (b.load ?? 0) - (a.load ?? 0));
  return top && (top.load ?? 0) >= mean * 1.25 ? differenceInCalendarDays(top.date, start) : null;
}

/** What this athlete's week is judged against, read once for all its arrangements. */
function wishOf(
  input: Engine,
  open: readonly Day[],
  plan: Dose,
  endurance: readonly EnduranceType[],
): WeekWish {
  const { prefs, gate, start, history } = input;
  const byOffset = new Map(open.map((day) => [day.offset, day]));
  const raceSports = endurance.filter(
    (type) =>
      prefs.raceSports.includes(type) &&
      !zoneLoaded(prefs, type) &&
      open.some((day) => day.usable.has(type)),
  );
  const total = raceSports.reduce((sum, type) => sum + MULTISPORT_SHARE[type], 0);
  const raceShare =
    raceSports.length > 1
      ? Object.fromEntries(raceSports.map((type) => [type, MULTISPORT_SHARE[type] / total]))
      : {};
  const rate = (entries: readonly EngineHistoryEntry[], prior: number) =>
    (entries.filter((entry) => entry.completed).length + prior * WEEKDAY_PRIOR) /
    (entries.length + WEEKDAY_PRIOR);
  const overall = rate(history, 0.7);
  const book = remembered(input.memo, 'sports', () =>
    sportBook(history, endurance, prefs.sportWeight, prefs.raceSports),
  );
  const goal = prefs.goalSport as EnduranceType | null;
  const shares = [...book.share.values()].reduce((a, b) => a + b, 0) || 1;
  const share = Object.fromEntries(
    endurance.map((type) => [
      type,
      prefs.goalFocused ? Number(type === goal) : (book.share.get(type) ?? 0) / shares,
    ]),
  );
  const turn = sportOfTheWeek(input, endurance);
  const carries = (type: EnduranceType) =>
    prefs.goalFocused
      ? Number(type === goal)
      : Math.min(
          1,
          (book.adherence.get(type) ?? 0) +
            (type === goal ? 0.1 : 0) +
            (type === turn ? SPORT_TURN_BONUS : 0),
        );
  const byWeekday = Array.from({ length: 7 }, (_, weekday) =>
    rate(
      history.filter((entry) => new Date(`${entry.date}T12:00:00`).getDay() === weekday),
      overall,
    ),
  );
  const isIndoors = input.profile?.ownedEquipment?.includes('bike_home_trainer') ?? false;
  // The race's sport on the days that take it; a day that forbids it is not the day of the long one.
  const forLong = endurance.filter((type) =>
    open.some(
      (day) =>
        !day.reduced &&
        day.length !== 'short' &&
        (day.maxMinutes ?? Infinity) >= BOUNDS[type].long[0] &&
        fitOf(prefs, day, endurance).includes(type),
    ),
  );
  const longSport =
    forLong.length > 0
      ? longSportOf(forLong, goal, endurance.length, (type) => share[type] ?? 0)
      : null;
  // A sport may have its own days: a pool on Tuesdays. The weekday speaks until it does.
  const keptOn = (weekday: number, sport: string) =>
    remembered(input.memo, `kept:${weekday}:${sport}`, () =>
      rate(
        history.filter(
          (entry) =>
            entry.type === sport && new Date(`${entry.date}T12:00:00`).getDay() === weekday,
        ),
        byWeekday[weekday],
      ),
    );
  // Unsaid, the long outing waits for the weekend, unless a weekday is clearly better kept.
  const beatsWeekend = (weekday: number) =>
    history.length >= KNOWN_FROM &&
    byWeekday[weekday] > Math.max(byWeekday[0], byWeekday[6]) + CLEARLY_KEPT;
  const offsetOf = (date: Date) => differenceInCalendarDays(date, start);
  // Of the days kept for long sessions, the one with the most room (ADR-225).
  const longDays = open.filter((day) => day.length === 'long');
  const hasWeekend = open.some(
    (day) => WEEKEND.has(day.weekday) && !day.reduced && endurance.some((t) => day.usable.has(t)),
  );
  const roomiest = Math.max(...longDays.map((day) => day.maxMinutes ?? Infinity));
  const around = gate.existingSessions.map((session) => ({
    offset: offsetOf(session.date),
    isHard: PLAN_GATE_HIGH_INTENSITY.has(session.intensity ?? ''),
  }));
  return {
    days: input.days,
    targetLoad: Math.min(plan.target, risingCeiling(input)),
    hard: plan.hard,
    rhythm: plan.sessions + around.filter((s) => s.offset >= 0 && s.offset < input.days).length,
    raceShare,
    raceSports,
    share: endurance.length > 1 ? share : {},
    carries: (sport) => carries(sport as EnduranceType),
    longSport,
    tired: open.filter((day) => day.tired).map((day) => day.offset),
    rough: (offset, sport) => {
      const date = dayKey(addDays(start, offset));
      const sky = input.conditions?.rough.find((day) => day.date === date);
      // Away, the sky read is not the one the athlete trains under.
      if (!sky || windowsOver(gate, date).length > 0) {
        return 0;
      }
      return sport === 'BIKE' && !isIndoors ? sky.bike : sport === 'RUN' ? sky.run : 0;
    },
    longGoal: (sport) => prefs.longCap(sport as EnduranceType),
    kept: (offset, sport) => keptOn(byOffset.get(offset)?.weekday ?? 0, sport),
    suits: (offset, sport, isLong) => {
      const day = byOffset.get(offset);
      const isPreferred = !day?.prefers.length || day.prefers.includes(sport);
      // A day kept for long sessions waits for one when the week has several to choose from.
      const isLongDay =
        longDays.length > 0
          ? day?.length === 'long' && (day.maxMinutes ?? Infinity) === roomiest
          : !hasWeekend || WEEKEND.has(day?.weekday ?? 1) || beatsWeekend(day?.weekday ?? 1);
      return isPreferred && (!isLong || isLongDay);
    },
    named: open
      .filter(({ weekday }) => gate.declaredWeek?.days?.[`${weekday}` as '0']?.slots?.length)
      .map((day) => day.offset),
    lastLong: lastLongOf(input),
    hardGap: prefs.masters ? 3 : 2,
    busy: [...new Set(around.map((s) => s.offset))].filter((o) => o >= 0 && o < input.days),
    hardAround: around.filter((s) => s.isHard).map((s) => s.offset),
    // A hike comes on top of the week chosen and moves what it meets: its week cannot be compared.
    inPlace: input.inPlace?.some(({ type }) => type === 'HIKE')
      ? NONE
      : new Set(
          (input.inPlace ?? []).map(
            ({ date, type }) => `${type}:${offsetOf(new Date(`${date}T00:00:00`))}`,
          ),
        ),
  };
}

/** What the athlete's health and pains ask for, said on the outings. */
function withHealthAdvice(input: Engine, session: EngineSession): EngineSession {
  const { spared } = input.prefs;
  const advice = [
    ...(spared.length > 0 ? [sparedAdvice(input.locale, spared[0].label)] : []),
    ...(input.gate.healthAdvice ?? []),
  ];
  return advice.length === 0 || session.type === 'STRENGTH'
    ? session
    : { ...session, rationale: [session.rationale, ...advice].filter(Boolean).join(' ') };
}

function weekOf(input: Engine, plan: Dose, sessions: Built[]): EngineWeek {
  const keys = sessions.filter((s) => s.role === 'hard' || s.role === 'long').length;
  return {
    summary: weekSummary({
      locale: input.locale,
      phase: input.phase,
      sessions: sessions.length,
      keys,
      load: sessions.reduce((sum, s) => sum + s.session.load, 0),
      light: plan.light,
    }),
    sessions: sessions.map((s) => {
      const words = easyAloneCopy(input.locale);
      // With no key session in the week, an easy one absorbs nothing: it builds on its own.
      const session =
        keys === 0 && s.session.rationale === words.easy
          ? { ...s.session, rationale: words.easyAlone }
          : s.session;
      return withHealthAdvice(input, withUsualPace(input, session));
    }),
    targetLoad: plan.target,
  };
}

/** Days before the goal race with nothing new in the legs. */
const NO_SPRINT_BEFORE_RACE = 14;
const NO_STRIDES_PHASES = new Set<PlanPhase>(['RACE']);

/**
 * Speed work the athlete asked for (ADR-234), put on a week already settled: hill sprints in the
 * place of a hard run when all allows them, else strides at the end of an easy run, else nothing.
 * The Gate reads the week again, and a refusal leaves it as it was.
 */
function withSpeedWork(input: Engine, light: boolean, built: Built[]): Built[] {
  const speed = input.profile?.speed;
  const { prefs } = input;
  const run = prefs.histories.RUN;
  if (
    !speed ||
    !run?.regular ||
    run.source !== 'recorded' ||
    prefs.level === 'novice' ||
    prefs.capacity !== 'FULL' ||
    input.gate.medicalClearanceOwed ||
    zoneLoaded(prefs, 'RUN') ||
    zoneEasing(prefs, 'RUN')
  ) {
    return built;
  }
  const isAccepted = (week: Built[]) =>
    evaluate(input, week).sessions.every((session) => session.status !== 'REJECTED');
  const sprinted = light ? null : withHillSprints(input, speed, built);
  if (sprinted && isAccepted(sprinted)) {
    return sprinted;
  }
  const strided = withStridesIn(input, speed, built);
  return strided && isAccepted(strided) ? strided : built;
}

function withHillSprints(input: Engine, speed: SpeedAsk, built: Built[]): Built[] | null {
  const { phase, prefs, start, races } = input;
  const inSeason = phase === 'BASE' || (phase === 'BUILD' && weekIndexOf(start) % 2 === 0);
  const hard = built.filter((b) => PLAN_GATE_HIGH_INTENSITY.has(b.session.intensity));
  if (!inSeason || !sprintsEarned(speed) || hard.length < 2) {
    return null;
  }
  const gap = prefs.masters ? 2 : 1;
  const isNear = (a: Built, b: Built, days: number) =>
    Math.abs(a.session.dayOffset - b.session.dayOffset) <= days;
  const place = hard.find((b) => {
    const date = addDays(start, b.session.dayOffset);
    const raceSoon = races.some((race) => {
      const days = Math.round((new Date(`${race}T00:00:00`).getTime() - date.getTime()) / 864e5);
      return days >= 0 && days <= NO_SPRINT_BEFORE_RACE;
    });
    return (
      b.session.type === 'RUN' &&
      !b.session.brick &&
      !b.slot.extra &&
      !b.slot.day.tired &&
      !raceSoon &&
      !built.some(
        (other) =>
          other !== b && (other.role === 'hard' || other.role === 'long') && isNear(other, b, gap),
      ) &&
      // Legs loaded the day before, or the same day, do not sprint.
      !built.some(
        (other) =>
          other.session.type === 'STRENGTH' &&
          other.role === 'strength' &&
          [0, 1].includes(b.session.dayOffset - other.session.dayOffset),
      )
    );
  });
  if (!place) {
    return null;
  }
  const date = dayKey(addDays(start, place.session.dayOffset));
  const session = hillSprintSession(sprintCount(speed.done, prefs.level, date), input.locale);
  const [, longest] = boundsOf(place.slot);
  if (session.minutes > longest) {
    return null;
  }
  const sprints: Built = {
    ...place,
    session: {
      ...place.session,
      intensity: 'VO2MAX',
      title: session.title,
      durationMin: session.minutes,
      load: session.load,
      rationale: session.rationale,
      endurancePrescription: session.prescription,
    },
  };
  return built.map((b) => (b === place ? sprints : b));
}

function withStridesIn(input: Engine, speed: SpeedAsk, built: Built[]): Built[] | null {
  if (input.phase && NO_STRIDES_PHASES.has(input.phase)) {
    return null;
  }
  const afterKey = (b: Built) =>
    built.some(
      (other) =>
        (other.role === 'hard' || other.role === 'long') &&
        b.session.dayOffset - other.session.dayOffset === 1,
    );
  for (const b of built) {
    const isEasyRun =
      b.role === 'easy' &&
      b.session.type === 'RUN' &&
      b.session.intensity === 'ENDURANCE' &&
      !b.slot.extra &&
      !b.slot.day.tired &&
      !b.slot.day.reduced;
    const prescription =
      isEasyRun && !afterKey(b) && b.session.endurancePrescription
        ? withStrides(b.session.endurancePrescription, speed.done, input.locale)
        : null;
    if (prescription) {
      const session = {
        ...b.session,
        endurancePrescription: prescription,
        load: prescriptionLoad(prescription),
      };
      return built.map((other) => (other === b ? { ...b, session } : other));
    }
  }
  return null;
}

/** Weeks before a B race that train for it rather than for the season alone. */
const STEP_SPECIFIC_DAYS = 28;

/**
 * A B race is prepared, not only rested for (ADR-226): the building weeks of its last month take
 * the specific phase's work, its race week keeping its own short taper.
 */
function sharpenedForStep(input: WeekEngineInput, phase: PlanPhase | null): PlanPhase | null {
  if (phase !== 'BASE' && phase !== 'BUILD') {
    return phase;
  }
  const near = (input.stepRaces ?? []).some((race) => {
    const daysToGo = differenceInCalendarDays(new Date(`${race.date}T00:00:00`), input.start);
    return race.priority === 'B' && daysToGo >= input.days && daysToGo <= STEP_SPECIFIC_DAYS;
  });
  return near ? 'PEAK' : phase;
}

/** An easy run says the pace the athlete already runs at, when their runs give one (ADR-217). */
function withUsualPace(input: Engine, session: EngineSession): EngineSession {
  const pace = input.prefs.usualPaceSecPerKm;
  const easy = session.intensity === 'ENDURANCE' || session.intensity === 'RECOVERY';
  return pace && session.type === 'RUN' && easy
    ? {
        ...session,
        rationale: `${session.rationale} ${usualPaceCopy(input.locale, paceLabel(pace))}`,
      }
    : session;
}

// ── Days ──────────────────────────────────────────────────────────────────────

function windowsOver(gate: GateContext, day: string) {
  return (gate.restrictions ?? []).filter((window) =>
    travelRangesOverlap(window, { startDate: day, endDate: day }),
  );
}

/** What the windows over a day let through: null for everything, [] for nothing. */
function permittedOver(windows: ReturnType<typeof windowsOver>): TravelDiscipline[] | null {
  if (windows.some((window) => window.trainingConstraint === 'NONE')) {
    return [];
  }
  return windows.reduce<TravelDiscipline[] | null>((kept, window) => {
    const permitted = permittedDisciplines(window);
    if (!permitted) {
      return kept;
    }
    return kept ? kept.filter((sport) => permitted.includes(sport)) : [...permitted];
  }, null);
}

function statusOver(gate: GateContext, day: string): 'free' | 'closed' | 'easy' {
  const declared = gate.activityStatus;
  if (!declared || declared.status === 'active') {
    return 'free';
  }
  if (declared.untilDate && day > declared.untilDate) {
    return 'free';
  }
  return declared.untilDate && declared.status !== 'injured' ? 'closed' : 'easy';
}

/** Time to get ready between the plan and its first session. */
const READY_IN = 60;
/** With no hour declared, today is still a day to train until then. */
const TODAY_ENDS = 21 * 60;

/** What is left of today, once the athlete's clock is read; the other days are whole. */
function stillAhead(input: Engine, day: string, free: Day['free']): Day['free'] {
  const clock = input.conditions?.clock;
  if (!clock || clock.dayId !== day) {
    return free;
  }
  const from = Math.ceil((clock.minute + READY_IN) / 15) * 15;
  return (free ?? [{ start: 0, end: TODAY_ENDS }])
    .map((slot) => ({ start: Math.max(slot.start, from), end: slot.end }))
    .filter((slot) => slot.end > slot.start);
}

function openDays(input: Engine, endurance: readonly EnduranceType[]): Day[] {
  const { gate } = input;
  if (gate.healthStopped) {
    return [];
  }
  const today = dayKey(gate.now);
  const declared = gate.declaredWeekdays ?? [];
  const races = new Set(input.races);
  const mainRaces = new Set(
    input.races.filter(
      (race) => !input.stepRaces?.some((step) => step.date === race && step.priority === 'C'),
    ),
  );
  const taken = new Set(gate.existingSessions.map((session) => dayKey(session.date)));
  const steps = stepRaceDays(input);
  // A hard session already planned keeps the days beside it easy, as a proposed one would.
  const nearHard = new Set(
    gate.existingSessions
      .filter((session) => PLAN_GATE_HIGH_INTENSITY.has(session.intensity ?? ''))
      .flatMap((session) => [-1, 1].map((shift) => dayKey(addDays(session.date, shift)))),
  );
  // Last week's Sunday ride counts on this Monday (ADR-229).
  const afterLong = new Set(
    gate.existingSessions
      .filter(
        ({ type, durationMin }) =>
          (type === 'RUN' || type === 'BIKE') && (durationMin ?? 0) >= LONG_TIRES_FROM,
      )
      .map((session) => dayKey(addDays(session.date, 1))),
  );
  const result: Day[] = [];
  for (let offset = 0; offset < input.days; offset += 1) {
    const date = addDays(input.start, offset);
    const day = dayKey(date);
    const weekday = date.getDay();
    const status = statusOver(gate, day);
    if (
      day < today ||
      races.has(day) ||
      taken.has(day) ||
      status === 'closed' ||
      (declared.length > 0 && !declared.includes(weekday))
    ) {
      continue;
    }
    const windows = windowsOver(gate, day);
    const permitted = permittedOver(windows);
    const strength: Usable[] = input.prefs.focus.none.has('STRENGTH') ? [] : ['STRENGTH'];
    // The verdict and the fatigue read one day, as the Gate reads them: the days after are
    // judged on their own morning (morning recalibration), not on how the athlete woke today.
    const morning = day === gate.trainingDayId ? morningOf(gate) : 'free';
    const base: Usable[] =
      morning === 'rest' ? ['MOBILITY'] : [...endurance, ...strength, 'MOBILITY'];
    // A public holiday keeps the day's sports, not its « short » nor its working-day slots.
    const holiday = (gate.publicHolidays ?? []).includes(day);
    const free = stillAhead(input, day, freeIntervals(gate, day, weekday, holiday));
    const maxMinutes = longestFree(free);
    const declaredDay = gate.declaredWeek?.days?.[`${weekday}` as '0'];
    const plan: typeof declaredDay =
      holiday && declaredDay ? { sports: declaredDay.sports } : declaredDay;
    // A day kept for some sports takes only those (the Gate says so on the session otherwise).
    const kept = plan?.sports?.length ? plan.sports : null;
    const usable = new Set(
      base.filter(
        (sport) =>
          (!permitted ||
            permitted.includes(sport as TravelDiscipline) ||
            (sport === 'MOBILITY' && permitted.includes('STRENGTH'))) &&
          (!kept ||
            kept.includes(sport as never) ||
            ((sport === 'STRENGTH' || sport === 'MOBILITY') &&
              (kept.includes('STRENGTH') || kept.includes('MOBILITY')))),
      ),
    );
    // Pools close on public holidays: another sport takes the day when there is one.
    if (holiday && (['RUN', 'BIKE', 'STRENGTH'] as const).some((sport) => usable.has(sport))) {
      usable.delete('SWIM');
    }
    const transition = transitionOn(gate.transitions, day);
    if (transition?.noRun) {
      usable.delete('RUN');
    }
    // A day whose free stretches hold no session is not a day to train.
    if (usable.size === 0 || (maxMinutes !== null && maxMinutes < 20)) {
      continue;
    }
    // Two days out of a race everything is short and easy; a C race is trained through.
    const eve = races.has(dayKey(addDays(date, 1))) || mainRaces.has(dayKey(addDays(date, 2)));
    // The day after a race is for recovery, never for intensity.
    const morningAfter = races.has(dayKey(addDays(date, -1)));
    const reduced =
      eve ||
      (transition?.short ?? false) ||
      morningAfter ||
      steps.easy.has(day) ||
      morning !== 'free' ||
      windows.some((window) => window.trainingConstraint === 'REDUCED');
    result.push({
      offset,
      date: day,
      weekday,
      usable,
      anySport: !permitted && !kept && !transition,
      tired: afterLong.has(day),
      reduced,
      transition,
      hardOk:
        // A hard session needs its warm-up and its work: forty minutes of the day, at least.
        (maxMinutes === null || maxMinutes >= HARD_SESSION_MIN) &&
        !reduced &&
        !transition &&
        status === 'free' &&
        !gate.medicalClearanceOwed &&
        !nearHard.has(day) &&
        !steps.noHard.has(day),
      length: plan?.length ?? null,
      prefers: plan?.sports ?? [],
      free,
      maxMinutes,
    });
  }
  return result;
}

// ── Dose ──────────────────────────────────────────────────────────────────────

type Dose = {
  target: number;
  sessions: number;
  hard: number;
  strength: number;
  light: boolean;
  /** Second sessions of a day, when more sessions are asked than the week has days. */
  doubles: number;
  /** Hard sessions the week already holds. */
  hardAlready: number;
  /** No count was asked for, and nothing holds the week back: it may take a session more. */
  mayGrow: boolean;
  /** The most sessions that leave a day of rest. */
  room: number;
};

/**
 * The days a step race shapes (ADR-207, Mujika & Padilla's short taper). A B race: the two days
 * before are short and easy, the three after hold no intensity and the first of them is short. A
 * C race is a hard session of its own: the days beside it hold no other.
 */
function stepRaceDays(input: WeekEngineInput): { easy: Set<string>; noHard: Set<string> } {
  const easy = new Set<string>();
  const noHard = new Set<string>();
  for (const race of input.stepRaces ?? []) {
    const date = new Date(`${race.date}T00:00:00`);
    const at = (shift: number) => dayKey(addDays(date, shift));
    if (race.priority === 'B') {
      [-2, -1, 1].forEach((shift) => easy.add(at(shift)));
      [-2, -1, 1, 2, 3].forEach((shift) => noHard.add(at(shift)));
    } else {
      [-1, 1].forEach((shift) => noHard.add(at(shift)));
    }
  }
  return { easy, noHard };
}

/** Step races inside the window, by priority. */
function stepRacesIn(input: WeekEngineInput, priority: 'B' | 'C'): number {
  const from = dayKey(input.start);
  const to = dayKey(addDays(input.start, input.days));
  return (input.stepRaces ?? []).filter(
    (race) => race.priority === priority && race.date >= from && race.date < to,
  ).length;
}

/** How today's reading lets today train: freely, easy and short, or mobility only. */
function morningOf(gate: GateContext): 'free' | 'easy' | 'rest' {
  if (gate.fatigueTrainingCapacity === 'REST_ONLY') {
    return 'rest';
  }
  const verdict = gate.decision?.overallVerdict;
  return verdict === 'RECOVER' ||
    verdict === 'CAUTION' ||
    verdict === 'TRAIN_EASY' ||
    gate.fatigueTrainingCapacity === 'LIGHT_ONLY' ||
    gate.fatigueTrainingCapacity === 'REDUCED'
    ? 'easy'
    : 'free';
}

/** A light week: the phase says so, or the athlete asked for one. */
function isLight(input: Engine): boolean {
  return (
    (input.phase !== null && LIGHT_PHASES.has(input.phase)) ||
    input.prefs.focus.lighter ||
    isBack(input) ||
    transitionShare(input) < 1
  );
}

/**
 * What the athlete's settings take off a planned load: fifty and over, a light week asked for.
 * An explicit target is theirs and stays whole.
 */
function settingsModulation(input: Engine): number {
  return (input.prefs.masters ? 0.9 : 1) * (input.prefs.focus.lighter ? 0.8 : 1);
}

function loadModulation(input: Engine): number {
  // A B race week carries its short taper and its recovery: three quarters of the load.
  return settingsModulation(input) * (stepRacesIn(input, 'B') > 0 ? 0.75 : 1);
}

/** Growth of a week without a season to follow, and the share a light one keeps. */
const ROLLING = { growth: 1.04, light: 0.72, loaded: 0.85 };

const recentWeeks = (input: Engine) => weeksBefore(input.gate, input.start);

/** The first week back after an absence or a long recovery (ADR-250). */
const isBack = (input: Engine) =>
  remembered(input.memo, 'back', () => isFirstWeekBack(input.gate, input.start));

/**
 * The share of its usual load the window may carry, day by day: nothing on a day ill, little on
 * the days that follow. One when no day is held back.
 */
function transitionShare(input: Engine): number {
  const shares = Array.from({ length: input.days }, (_, offset) => {
    const day = dayKey(addDays(input.start, offset));
    if (statusOver(input.gate, day) === 'closed') {
      return 0;
    }
    return transitionOn(input.gate.transitions, day)?.load ?? 1;
  });
  return shares.reduce((sum, share) => sum + share, 0) / Math.max(1, input.days);
}

/** The most the days after a race, an illness or an absence let the week carry (ADR-250). */
function underTransition(input: Engine, full: number): number {
  const share = Math.min(transitionShare(input), isBack(input) ? RETURN_SHARE : 1);
  return share < 1 ? Math.min(full, (heldOf(recentWeeks(input)) || full) * share) : full;
}

/**
 * The week's load without a season (ADR-229): a step over the load held, a light week after three
 * loaded ones. Taken from the last four weeks' mean, each week landed a little under the one
 * before, and an athlete who did everything asked of them lost their fitness. Sessions planned
 * before the week starts count as done: written ahead, it read them as days off.
 */
function rollingLoad(input: Engine): number | null {
  const { start } = input;
  const weeks = recentWeeks(input);
  const held = heldOf(weeks);
  // Nothing in a month: a start, not a return to what was held before it.
  if (weeks.slice(-4).every((load) => load === 0)) {
    return null;
  }
  // On the calendar, not on the load: a light week at the sessions' floors still reads as loaded.
  const isDue =
    weekIndexOf(start) % 4 === 3 && weeks.slice(-2).every((load) => load >= held * ROLLING.loaded);
  // One week known at all: it is the only figure there is.
  // Last week's stands as it is: halved, a beginner's second week was half their first (ADR-251).
  const base = held > 0 ? held : weeks.at(-1)! || Math.max(...weeks) / 2;
  return base * (isDue ? ROLLING.light : ROLLING.growth);
}

/** The week's full load: asked, else the plan's, else the history's within what it tolerates. */
function fullLoad(input: Engine, chronic: number): number {
  const { gate, start } = input;
  const planWeek = gate.planWeeks.find((week) => weekKey(week.weekStart) === weekKey(start));
  // The season's figure handed over as a target is the season's still: age and asks weigh on it.
  if (input.targetLoad !== null && input.targetLoad !== planWeek?.targetLoad) {
    return input.targetLoad;
  }
  if (planWeek) {
    // The plan's own week already takes its step race's taper off.
    // A light week is light beside what was really trained, not beside what the season hoped for.
    const lately = Math.max(...recentWeeks(input).slice(-3));
    const light = planWeek.isDeload && lately > 0 ? lately * ROLLING.light : Infinity;
    return Math.min(planWeek.targetLoad, light) * settingsModulation(input);
  }
  const rolling = rollingLoad(input);
  const fromHistory =
    rolling !== null
      ? rolling * (input.phase ? PHASE_LOAD[input.phase] : 1)
      : coldStartWeeklyLoad(gate.declaredSessionsPerWeek);
  const acute = trainingLoadAt(gate.dailyTrainingStress, startOfWeek(start, WEEK_OPTS)).weeklyLoad;
  const ceiling = Math.max(acute, chronic) * ACWR_THRESHOLDS.OVERLOAD_MODERATE;
  const tolerated = ceiling > 0 ? Math.min(fromHistory, ceiling) : fromHistory;
  return tolerated * loadModulation(input);
}

/** Hard sessions: two in a full week, one when it is light, easy or has a race, three at most. */
function hardCount(input: Engine, sessions: number, light: boolean, hardAlready: number) {
  const intensity = input.gate.declaredWeek?.intensity;
  const windowEnd = dayKey(addDays(input.start, input.days));
  const hasRace = input.races.some((race) => race >= dayKey(input.start) && race < windowEnd);
  // Three sessions: one quality, one long, one easy; two quality sessions from four (ADR-205).
  let hard = sessions >= 4 ? 2 : sessions >= 2 ? 1 : 0;
  if ((intensity === 'max' && sessions >= 6) || (input.prefs.focus.harder && !light)) {
    hard = Math.min(sessions - 1, hard + 1);
  }
  // A light week of the plan keeps one hard session, short: the volume rests, not the intensity.
  const isDeload = input.gate.planWeeks.some(
    (week) => week.isDeload && weekKey(week.weekStart) === weekKey(input.start),
  );
  const isShortOfSleep = input.conditions?.shortOfSleep ?? false;
  if (intensity === 'easy' || light || hasRace || isDeload || isShortOfSleep) {
    hard = Math.min(hard, 1);
  }
  // Limited or worse: the Gate takes the intensity away, so the week holds none; reduced, one
  // quality session at most, in a sport the pain leaves alone (ADR-205).
  if (input.prefs.capacity === 'LIMITED' || input.prefs.capacity === 'UNABLE') {
    hard = 0;
  }
  if (input.prefs.capacity === 'REDUCED') {
    hard = Math.min(hard, 1);
  }
  // Back from an absence, the effort of a race held at tempo waits for the volume.
  if (isBack(input) && input.prefs.heldRace) {
    hard = 0;
  }
  const most = Math.min(MAX_HARD_PER_WEEK, input.prefs.rules.maxHard);
  // A C race is one of the week's hard sessions.
  return Math.max(0, Math.min(hard, most - hardAlready - stepRacesIn(input, 'C')));
}

/**
 * Two strength sessions protect the tendons (ADR-112), but strength is the session athletes keep
 * least: below seven sessions the second, and below four the first, would take an endurance day
 * they keep better.
 */
function strengthCount(input: Engine, sessions: number, light: boolean, hasEndurance: boolean) {
  const { focus } = input.prefs;
  if (focus.none.has('STRENGTH')) {
    return 0;
  }
  if (!hasEndurance) {
    return sessions;
  }
  const wanted = focus.more.has('STRENGTH') ? 1 : 0;
  // Once the race's own work starts, one session keeps the strength built before it.
  const isBuilding = input.phase !== 'BUILD' && input.phase !== 'PEAK';
  if (sessions >= 7 && !light && (isBuilding || !input.prefs.raceSports.length)) {
    return 2;
  }
  return Math.min(2, (sessions >= 4 ? 1 : 0) + wanted);
}

/** What the week should carry, in load and in sessions, from the plan, the history or the ask. */
function weekDose(input: Engine, openCount: number, hasEndurance: boolean): Dose {
  const { gate, start } = input;
  const recent = stressBetween(gate, addDays(start, -28), start);
  const chronic = recent.reduce((sum, entry) => sum + (entry.load ?? 0), 0) / 4;
  const trainedDays = new Set(
    recent.filter((entry) => (entry.load ?? 0) > 0).map((entry) => dayKey(new Date(entry.date))),
  ).size;
  const light = isLight(input);
  const full = underTransition(input, fullLoad(input, chronic));

  const windowEnd = addDays(start, input.days);
  const inWindow = gate.existingSessions.filter(
    (session) => session.date >= start && session.date < windowEnd,
  );
  const share = Math.min(input.days, 7) / 7;
  const target = Math.max(
    0,
    Math.round(full * share - inWindow.reduce((sum, s) => sum + (s.load ?? 0), 0)),
  );

  const keptLately = input.history.filter(
    (entry) => entry.completed && entry.date >= dayKey(addDays(start, -28)),
  ).length;
  // Unsaid, the rhythm the athlete keeps: the busier of their training days and their kept
  // sessions over four weeks, never under three — asking for a week is asking to train.
  const declared = gate.declaredSessionsPerWeek ?? null;
  const kept = Math.max(3, Math.round(Math.max(trainedDays, keptLately) / 4));
  // A season that climbs needs more sessions, not only longer ones: one above the rhythm kept
  // when the plan's week no longer fits in it (ADR-226).
  const planned = gate.planWeeks.some((week) => weekKey(week.weekStart) === weekKey(start));
  const crowded = planned && !light && full > kept * COMFORTABLE_SESSION_LOAD;
  const wanted = declared ?? (crowded ? kept + 1 : kept);
  // Undeclared, a session must carry its share: a small budget makes fewer, not shorter, ones.
  // Nor on the days after a race or an illness: the rhythm declared is the one of a usual week.
  const affordable =
    declared && transitionShare(input) === 1
      ? Infinity
      : Math.max(2, Math.floor(full / MIN_SESSION_LOAD));
  const asked = Math.max(
    0,
    Math.round(Math.min(10, Math.max(1, wanted)) * share) - inWindow.length,
  );
  // No rhythm yet in any sport: one session more than they keep, whatever was declared (ADR-217).
  const sessions = Math.min(openCount, affordable, asked, input.prefs.sessionCount ?? Infinity);
  // More sessions declared than days to train: a level that can take them gets second sessions.
  const doubles =
    declared && declared > 7 && hasEndurance && !light && sessions === openCount
      ? Math.min(asked - sessions, input.prefs.rules.maxDoubles)
      : 0;
  const hardAlready = inWindow.filter(
    (session) => session.intensity && PLAN_GATE_HIGH_INTENSITY.has(session.intensity),
  ).length;
  return {
    target,
    sessions,
    hard: hasEndurance ? hardCount(input, sessions, light, hardAlready) : 0,
    strength: strengthCount(input, sessions, light, hasEndurance),
    light,
    doubles,
    hardAlready,
    mayGrow:
      declared === null &&
      !light &&
      !input.conditions?.shortOfSleep &&
      input.prefs.sessionCount === null &&
      input.prefs.capacity === 'FULL' &&
      full >= (sessions + 1) * MIN_SESSION_LOAD,
    room: Math.max(sessions, Math.min(input.days, 7) - 1 - inWindow.length),
  };
}

// ── Placement ─────────────────────────────────────────────────────────────────

/**
 * The spread days, with enough days fit for intensity when the open week has them: a free day
 * left out while the chosen ones all sit by a planned hard session lost the week's intensity.
 */
function withHardDays(open: readonly Day[], chosen: Day[], hard: number): Day[] {
  const picked = [...chosen];
  const fresh = (day: Day) => day.hardOk;
  const spare = open.filter((day) => fresh(day) && !picked.includes(day));
  while (picked.filter(fresh).length < hard && spare.length > 0) {
    const fit = spare.shift()!;
    const [swap] = picked
      .filter((day) => !fresh(day) && day.length !== 'long')
      .sort((a, b) => Math.abs(a.offset - fit.offset) - Math.abs(b.offset - fit.offset));
    if (!swap) {
      break;
    }
    picked.splice(picked.indexOf(swap), 1, fit);
  }
  return picked.sort((a, b) => a.offset - b.offset);
}

/** Days spread over the window, the declared long day kept when there is one. */
function chooseDays(days: readonly Day[], count: number): Day[] {
  if (days.length <= count) {
    return [...days];
  }
  const picked = new Set(
    Array.from({ length: count }, (_, i) => Math.floor(((i + 0.5) * days.length) / count)),
  );
  const longDay = days.findIndex((day) => day.length === 'long');
  const anchor =
    longDay >= 0 ? longDay : days.findIndex((day) => day.weekday === 0 || day.weekday === 6);
  if (anchor >= 0 && !picked.has(anchor)) {
    const [nearest] = [...picked].sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
    picked.delete(nearest);
    picked.add(anchor);
  }
  return [...picked].sort((a, b) => a - b).map((index) => days[index]);
}

/**
 * The day after a long outing gives its place to the next one when that one is free: kept, it took
 * an easy session and pushed the hard ones against the long day (ADR-229).
 */
function pastTiredDays(open: readonly Day[], chosen: Day[]): Day[] {
  const picked = new Set(chosen);
  for (const day of chosen.filter(({ tired, length }) => tired && length !== 'long')) {
    const next = open.find(({ offset }) => offset === day.offset + 1);
    if (next && !next.tired && !picked.has(next)) {
      picked.delete(day);
      picked.add(next);
    }
  }
  return [...picked].sort((a, b) => a.offset - b.offset);
}

function longDayOf(days: readonly Day[], endurance: readonly EnduranceType[]): Day | null {
  const fit = days.filter(
    (day) => !day.reduced && day.length !== 'short' && endurance.some((t) => day.usable.has(t)),
  );
  const room = (day: Day) => day.maxMinutes ?? Infinity;
  // Several days marked long: the one with the most room, not the first of the week (ADR-225).
  const marked = fit.filter((day) => day.length === 'long');
  const roomiest = Math.max(...marked.map(room));
  return (
    marked.find((day) => room(day) === roomiest) ??
    [...fit].reverse().find((day) => day.weekday === 0 || day.weekday === 6) ??
    fit.at(-1) ??
    null
  );
}

/** The days furthest apart from each other and from the long one; never two in a row. */
function hardDaysOf(
  days: readonly Day[],
  count: number,
  long: Day | null,
  endurance: readonly EnduranceType[],
  /** `before`: days before the long one left free, the eve holds the other long outing (ADR-229). */
  { minGap, before = 0 }: { minGap: number; before?: number },
): Day[] {
  const usable = days.filter(
    (day) => day !== long && day.hardOk && endurance.some((t) => day.usable.has(t)),
  );
  // The day after the long session is easy, when the week has another day to give.
  const rested = usable.filter((day) => !day.tired && (!long || day.offset !== long.offset + 1));
  const clear = rested.filter(
    (day) => !long || day.offset > long.offset || long.offset - day.offset > before,
  );
  const wanted = Math.min(count, usable.length);
  for (const pool of [clear, rested]) {
    const spread = widest(pool, wanted, long, minGap);
    if (spread.length === wanted) {
      return spread;
    }
  }
  return widest(rested.length >= wanted ? rested : usable, count, long, minGap);
}

/** The `count` days of the pool best spread, or as many as their spacing allows. */
function widest(pool: readonly Day[], count: number, long: Day | null, minGap: number): Day[] {
  for (let size = Math.min(count, pool.length); size > 0; size -= 1) {
    let best: { days: Day[]; gap: number } | null = null;
    for (const combo of subsets(pool, size)) {
      const between = combo.flatMap((day, i) =>
        combo.slice(i + 1).map((other) => other.offset - day.offset),
      );
      const fromLong = long ? combo.map((day) => Math.abs(long.offset - day.offset)) : [];
      const least = (gaps: number[]) => (gaps.length > 0 ? Math.min(...gaps) : 7);
      // The closest call first, then the hard sessions' own spacing.
      const gap = least([...between, ...fromLong]) * 10 + least(between);
      const spaced = combo.every((day, i) => i === 0 || day.offset - combo[i - 1].offset >= minGap);
      if (spaced && (!best || gap > best.gap)) {
        best = { days: combo, gap };
      }
    }
    if (best) {
      return best.days;
    }
  }
  return [];
}

/** Strength off the hard and long days, apart from each other, never on the eve of either. */
function strengthDaysOf(
  chosen: readonly Day[],
  taken: ReadonlySet<Day>,
  hard: readonly Day[],
  long: Day | null,
  count: number,
): Day[] {
  const picked: Day[] = [];
  const free = chosen.filter((day) => !taken.has(day) && day.usable.has('STRENGTH'));
  // A day that cannot take intensity is the right one for strength: it keeps the others free.
  const score = (day: Day) =>
    (day.prefers.includes('STRENGTH') ? 4 : 0) +
    (day.hardOk ? 0 : 2) -
    (hard.some((h) => h.offset === day.offset + 1) ? 6 : 0) -
    (long?.offset === day.offset + 1 ? 4 : 0) -
    (picked.some((p) => Math.abs(p.offset - day.offset) <= 1) ? 3 : 0);
  while (picked.length < count) {
    const [next] = free
      .filter((day) => !picked.includes(day))
      .sort((a, b) => score(b) - score(a) || a.offset - b.offset);
    if (!next) {
      break;
    }
    picked.push(next);
  }
  return picked;
}

/** The least of the week's endurance sessions a sport of the race takes. */
const RACE_SPORT_SHARE = 0.25;

/** Enough to pass a sport a little better kept, never one the athlete does keep. */
const SPORT_TURN_BONUS = 0.3;

type SportBook = {
  share: Map<EnduranceType, number>;
  adherence: Map<EnduranceType, number>;
  best: EnduranceType | null;
};

/** The sports the athlete trains, and keeps: completions over planned, smoothed. */
function sportBook(
  history: readonly EngineHistoryEntry[],
  endurance: readonly EnduranceType[],
  weight: Preferences['sportWeight'],
  raceSports: Preferences['raceSports'],
): SportBook {
  const share = new Map<EnduranceType, number>();
  const adherence = new Map<EnduranceType, number>();
  let best: EnduranceType | null = null;
  for (const type of endurance) {
    const ofType = history.filter((entry) => entry.type === type);
    const done = ofType.filter((entry) => entry.completed).length;
    const kept = (done + 1) / (ofType.length + 2);
    // What they complete, how surely, times what the race, the request and the zones ask.
    share.set(type, (done + 1) * kept * weight(type));
    adherence.set(type, kept);
    if (ofType.length >= 4 && (!best || adherence.get(type)! > adherence.get(best)!)) {
      best = type;
    }
  }
  // Shares follow what is completed, so a sport planned less is completed less, and leaves the
  // week for good: a race of several sports keeps a place for each (ADR-226).
  if (raceSports.length > 1) {
    const total = [...share.values()].reduce((a, b) => a + b, 0);
    for (const type of endurance.filter((sport) => raceSports.includes(sport))) {
      share.set(
        type,
        Math.max(share.get(type)!, total * RACE_SPORT_SHARE * Math.min(1, weight(type))),
      );
    }
  }
  return { share, adherence, best };
}

/** The race's sports with a rhythm: they take turns at the week's quality. */
const hardSportsOf = (prefs: Preferences, endurance: readonly EnduranceType[]) =>
  endurance.filter(
    (type) => prefs.raceSports.includes(type) && prefs.histories[type]?.regular !== false,
  );

/** Whose turn the quality is, out of step with the efforts: none keeps the same one all season. */
function sportOfTheWeek(input: Engine, endurance: readonly EnduranceType[]) {
  const sports = hardSportsOf(input.prefs, endurance);
  const week = weekIndexOf(input.start);
  const turn = week + Math.floor(week / hardEffortsOf(input).length);
  return sports.length > 1 ? sports[turn % sports.length] : null;
}

/** Whether a sport loads a zone, asked for every session of every arrangement. */
const zoneAnswers = new WeakMap<object, Map<EnduranceType, boolean>>();
function loadsZone(zones: Preferences['zones'], type: EnduranceType): boolean {
  const known = zoneAnswers.get(zones) ?? new Map<EnduranceType, boolean>();
  zoneAnswers.set(zones, known);
  if (!known.has(type)) {
    known.set(type, sportZoneConflicts(type, zones).length > 0);
  }
  return known.get(type)!;
}

function zoneLoaded(prefs: Preferences, type: EnduranceType): boolean {
  return loadsZone(prefs.zones, type);
}

/** A sport that loads a zone coming back (ADR-212). */
function zoneEasing(prefs: Preferences, type: EnduranceType): boolean {
  return loadsZone(prefs.easing, type);
}

/** The hardest effort a sport loading a zone coming back takes: threshold, never above. */
const EASING_EFFORTS = new Set<string>(['TEMPO', 'THRESHOLD']);
function easedEffort(prefs: Preferences, type: EnduranceType, effort: Effort): Effort {
  return zoneEasing(prefs, type) && !EASING_EFFORTS.has(effort) ? 'THRESHOLD' : effort;
}

/** The longest outing in a sport loading a zone coming back. */
export const EASING_LONG_MAX = 90;

/** The sports a day may hold: one loading a protected zone only when the day has nothing else. */
function fitOf(prefs: Preferences, day: Day, endurance: readonly EnduranceType[]) {
  const fit = endurance.filter((type) => day.usable.has(type));
  const safe = fit.filter((type) => !zoneLoaded(prefs, type));
  return safe.length > 0 ? safe : fit;
}

/** What a race or a zone lets the long outing last; null for the others. */
function longCapOf(prefs: Preferences, type: EnduranceType, role: SessionRole): number | null {
  if (role !== 'long') {
    return null;
  }
  return zoneEasing(prefs, type)
    ? Math.min(EASING_LONG_MAX, prefs.longCap(type) ?? Infinity)
    : prefs.longCap(type);
}

/** The race's sport for the long one; else a ride for a multisport athlete; else the most owed. */
function longSportOf(
  fit: readonly EnduranceType[],
  goal: EnduranceType | null,
  sports: number,
  deficit: (type: EnduranceType) => number,
): EnduranceType {
  if (goal && fit.includes(goal)) {
    return goal;
  }
  if (sports > 1 && fit.includes('BIKE')) {
    return 'BIKE';
  }
  return [...fit].sort((a, b) => deficit(b) - deficit(a))[0];
}

/** The engine's own order: the long day first, the hard ones away from it, strength off both. */
function keyDays(
  prefs: Preferences,
  chosen: readonly Day[],
  dose: Dose,
  endurance: readonly EnduranceType[],
) {
  const gap = prefs.masters ? 3 : 2; // fifty and over, hard sessions stand three days apart
  const wantsLong = dose.sessions - dose.hard - dose.strength >= 1;
  let long = wantsLong ? longDayOf(chosen, endurance) : null;
  const isLongRace = prefs.raceSports.includes('RUN') && prefs.raceSports.includes('BIKE');
  const eveKept = isLongRace && dose.sessions - dose.strength >= SESSIONS_FOR_TWO_LONGS ? 2 : 0;
  let hardDays = hardDaysOf(chosen, dose.hard, long, endurance, { minGap: gap, before: eveKept });
  // Days fit for intensity are scarce: the hard sessions take them, the long one what is left.
  if (long?.hardOk && hardDays.length < dose.hard) {
    hardDays = hardDaysOf(chosen, dose.hard, null, endurance, { minGap: gap });
    long = longDayOf(
      chosen.filter((day) => !hardDays.includes(day)),
      endurance,
    );
  }
  // Hard then long, never long then hard: when the two must touch, the quality comes first.
  const after = long ? hardDays.findIndex((day) => day.offset === long!.offset + 1) : -1;
  if (long && after >= 0) {
    const hard = hardDays[after];
    const spaced = hardDays.every(
      (day, i) => i === after || Math.abs(day.offset - long!.offset) >= gap,
    );
    const swappable =
      spaced &&
      long.hardOk &&
      !hard.reduced &&
      hard.length !== 'short' &&
      endurance.some((t) => hard.usable.has(t));
    if (swappable) {
      hardDays[after] = long;
      long = hard;
    }
  }
  const strengthDays = strengthDaysOf(
    chosen,
    new Set([...(long ? [long] : []), ...hardDays]),
    hardDays,
    long,
    dose.strength,
  );
  return { long, hardDays, strengthDays };
}

function placeSlots(
  input: Engine,
  open: readonly Day[],
  dose: Dose,
  endurance: readonly EnduranceType[],
): Slot[] {
  const { prefs, arrangement } = input;
  const chosen = arrangement
    ? open.filter((day) => arrangement.has(day.offset))
    : withHardDays(open, pastTiredDays(open, chooseDays(open, dose.sessions)), dose.hard);
  const given = (day: Day) => arrangement?.get(day.offset);
  const book = remembered(input.memo, 'sports', () =>
    sportBook(input.history, endurance, prefs.sportWeight, prefs.raceSports),
  );
  const { long, hardDays, strengthDays } = arrangement
    ? {
        long: chosen.find((day) => given(day)?.job === 'long') ?? null,
        hardDays: chosen.filter((day) => given(day)?.job === 'hard'),
        strengthDays: chosen.filter((day) => given(day)?.job === 'strength'),
      }
    : keyDays(prefs, chosen, dose, endurance);
  const hardSet = new Set(hardDays);
  const strengthSet = new Set(strengthDays);

  const assigned = new Map<EnduranceType, number>();
  const enduranceSlots = chosen.filter((day) => !strengthSet.has(day)).length;
  const totalShare = [...book.share.values()].reduce((a, b) => a + b, 0) || 1;
  const deficit = (type: EnduranceType) =>
    ((book.share.get(type) ?? 0) / totalShare) * enduranceSlots - (assigned.get(type) ?? 0);
  const take = (type: EnduranceType) => assigned.set(type, (assigned.get(type) ?? 0) + 1);
  const options = (day: Day) => fitOf(prefs, day, endurance);

  const phaseHard = hardEffortsOf(input);
  const weekIndex = weekIndexOf(input.start);
  // Each week starts one further in the phase's list, so no two weeks running repeat a session.
  const turn = weekIndex % phaseHard.length;
  const hardEfforts = [...phaseHard.slice(turn), ...phaseHard.slice(0, turn)];
  const turnOf = sportOfTheWeek(input, endurance);

  const slots: Slot[] = [];
  if (long) {
    const fit = options(long);
    const goal = prefs.goalSport as EnduranceType | null;
    const type =
      (given(long)?.type as EnduranceType) ?? longSportOf(fit, goal, endurance.length, deficit);
    take(type);
    // No long outing on an active pain: the runs stay moderate while it settles (ADR-205).
    const role = zoneLoaded(prefs, type) ? 'easy' : 'long';
    slots.push({
      day: long,
      role,
      type,
      intensity: 'ENDURANCE',
      best: false,
      cap: zoneLoaded(prefs, type) ? PAIN_SESSION_MAX : longCapOf(prefs, type, 'long'),
    });
  }
  let lastHard: EnduranceType | null = null;
  const easingHard = new Set<EnduranceType>();
  hardDays.forEach((day, index) => {
    // The sport they complete best, the race's breaking ties.
    // The race's sport carries the quality when the race is a single sport and in sight.
    const score = (type: EnduranceType) =>
      (book.adherence.get(type) ?? 0) +
      (type === prefs.goalSport ? (prefs.goalFocused ? 1 : 0.1) : 0) +
      // The week's quality moves from one sport of the race to the next (ADR-228).
      (type === turnOf ? SPORT_TURN_BONUS : 0);
    // A sport another hard day cannot do without is left to it: not two hard runs in one week.
    const reserved = (type: EnduranceType) =>
      hardDays.some((other) => other !== day && options(other).every((only) => only === type));
    const rank = (type: EnduranceType) => score(type) - (reserved(type) ? 1 : 0);
    const ranked = [...options(day)].sort((a, b) => rank(b) - rank(a) || deficit(b) - deficit(a));
    const varied = ranked.find(
      (type) =>
        type !== lastHard &&
        (book.adherence.get(ranked[0]) ?? 0) - (book.adherence.get(type) ?? 0) < 0.15,
    );
    const type = (given(day)?.type as EnduranceType) ?? varied ?? ranked[0];
    lastHard = type;
    take(type);
    // Only a sport the pain leaves alone carries intensity; else the day stays easy (ADR-205).
    // A zone coming back takes one hard session a week in its sport, at threshold at most.
    if (zoneLoaded(prefs, type) || (zoneEasing(prefs, type) && easingHard.has(type))) {
      slots.push({ day, role: 'easy', type, intensity: 'ENDURANCE', best: false });
      return;
    }
    if (zoneEasing(prefs, type)) {
      easingHard.add(type);
    }
    slots.push({
      day,
      role: 'hard',
      type,
      // Without a threshold for the sport, hard means felt: tempo, not a zone the app can't set.
      intensity: easedEffort(
        prefs,
        type,
        prefs.measured(type)
          ? effortFor(prefs.level, hardEfforts[index % hardEfforts.length] as 'TEMPO')
          : 'TEMPO',
      ),
      best: type === book.best,
    });
  });
  for (const day of strengthDays) {
    slots.push({ day, role: 'strength', type: 'STRENGTH', intensity: 'ENDURANCE', best: false });
  }
  for (const day of chosen) {
    if (day === long || hardSet.has(day) || strengthSet.has(day)) {
      continue;
    }
    const fit = options(day);
    if (fit.length === 0) {
      if (day.usable.has('STRENGTH') || day.usable.has('MOBILITY')) {
        slots.push({ day, role: 'mobility', type: 'STRENGTH', intensity: 'RECOVERY', best: false });
      }
      continue;
    }
    // Toward a single-sport race in sight, its sport takes the easy days it can.
    const goal = prefs.goalFocused ? (prefs.goalSport as EnduranceType | null) : null;
    const [owed] = [...fit].sort(
      (a, b) =>
        Number(day.prefers.includes(b)) - Number(day.prefers.includes(a)) ||
        Number(b === goal) - Number(a === goal) ||
        deficit(b) - deficit(a),
    );
    const type = (given(day)?.type as EnduranceType) ?? owed;
    take(type);
    const afterHard = hardDays.some((hard) => hard.offset === day.offset - 1);
    slots.push({
      day,
      role: afterHard ? 'recovery' : 'easy',
      type,
      intensity: afterHard ? 'RECOVERY' : 'ENDURANCE',
      best: false,
      cap: zoneLoaded(prefs, type) ? PAIN_SESSION_MAX : null,
    });
  }
  if (!arrangement && enduranceSlots >= prefs.raceSports.length) {
    keepEveryRaceSport(prefs, slots, endurance);
  }
  const run =
    secondLong(prefs, slots, hardDays) ??
    (arrangement ? null : swappedLongRun(prefs, slots, hardDays));
  if (run) {
    run.role = 'long';
    run.cap = prefs.longCap('RUN');
  }
  slots.push(...brickRun(input, slots, endurance));
  slots.push(...doubles(input, slots, dose.doubles, endurance, deficit));
  // By day, the day's first session before its brick run or its second session.
  const ordered = slots.sort(
    (a, b) => a.day.offset - b.day.offset || Number(!!a.extra) - Number(!!b.extra),
  );
  return rotated(input, ordered).map((slot) => {
    if (!isEndurance(slot.type)) {
      return slot;
    }
    const steady = withoutRhythmEasy(prefs, slot);
    const cap = levelCap(prefs, steady);
    return { ...steady, cap, floor: levelFloor(prefs, { ...steady, cap }) };
  });
}

/** Endurance sessions a week needs before each sport of the race must have one. */

/**
 * A race of several sports trains each every week (ADR-226): the days' preferences and the hard
 * sessions could leave one out. It takes a session of a sport that has two, an easy one first.
 */
function keepEveryRaceSport(
  prefs: Preferences,
  slots: Slot[],
  endurance: readonly EnduranceType[],
) {
  if (prefs.raceSports.length < 2) {
    return;
  }
  const count = (type: ActivityType) => slots.filter((slot) => slot.type === type).length;
  // Twice each once the week has room for it: one swim a week keeps, two improve.
  const wanted =
    slots.filter((slot) => isEndurance(slot.type)).length >= prefs.raceSports.length * 2 ? 2 : 1;
  for (const type of endurance) {
    if (!prefs.raceSports.includes(type) || count(type) >= wanted || zoneLoaded(prefs, type)) {
      continue;
    }
    const [given] = slots
      .filter(
        (slot) => slot.role !== 'long' && slot.day.usable.has(type) && count(slot.type) > wanted,
      )
      .filter((slot) => isEndurance(slot.type))
      .sort((a, b) => Number(a.role === 'hard') - Number(b.role === 'hard'));
    if (!given) {
      continue;
    }
    given.type = type;
    given.best = false;
    given.cap = null;
    if (given.role === 'hard') {
      const effort = prefs.measured(type) ? given.intensity : 'TEMPO';
      given.intensity = easedEffort(prefs, type, effort);
    }
  }
}

/** Endurance sessions a week needs to hold a long ride and a long run. */
const SESSIONS_FOR_TWO_LONGS = 4;

/**
 * The long run of a race that is ridden and run (ADR-226): the long day goes to the ride, so the
 * run had no long outing to grow. The easy run with the most room becomes it, never the day
 * before a hard session nor on a sore zone.
 */
function secondLong(prefs: Preferences, slots: readonly Slot[], hardDays: readonly Day[]) {
  const ridden = slots.some((slot) => slot.role === 'long' && slot.type === 'BIKE');
  const enough = slots.filter((slot) => isEndurance(slot.type)).length >= SESSIONS_FOR_TWO_LONGS;
  if (
    !ridden ||
    !enough ||
    !prefs.raceSports.includes('RUN') ||
    !prefs.raceSports.includes('BIKE')
  ) {
    return null;
  }
  if (zoneLoaded(prefs, 'RUN') || zoneEasing(prefs, 'RUN') || prefs.runWalkBout !== null) {
    return null;
  }
  const room = (slot: Slot) => slot.day.maxMinutes ?? Infinity;
  return (
    slots
      .filter(
        ({ type, role, day }) =>
          type === 'RUN' &&
          role === 'easy' &&
          !day.reduced &&
          day.length !== 'short' &&
          !hardDays.some((hard) => hard.offset === day.offset + 1),
      )
      .sort((a, b) => (room(b) === room(a) ? 0 : room(b) - room(a)))[0] ?? null
  );
}

/** Trades an easy run kept short against another sport's open day, for the long run to have one. */
function swappedLongRun(prefs: Preferences, slots: readonly Slot[], hardDays: readonly Day[]) {
  const isOpen = ({ role, day }: Slot) =>
    role === 'easy' &&
    !day.reduced &&
    day.length !== 'short' &&
    day.usable.has('RUN') &&
    !hardDays.some((hard) => hard.offset === day.offset + 1);
  const open = slots.find((slot) => (slot.type === 'SWIM' || slot.type === 'BIKE') && isOpen(slot));
  const run = slots.find(
    ({ type, role, day }) =>
      type === 'RUN' &&
      (role === 'easy' || role === 'recovery') &&
      open &&
      day.usable.has(open.type),
  );
  if (!open || !run) {
    return null;
  }
  [open.type, run.type] = [run.type, open.type];
  open.cap = null;
  run.cap = null;
  const found = secondLong(prefs, slots, hardDays);
  if (!found) {
    [open.type, run.type] = [run.type, open.type];
  }
  return found;
}

/**
 * A sport the athlete has no rhythm in yet takes no intensity (ADR-217, ADR-218): frequency
 * first, then length, then intensity.
 */
function withoutRhythmEasy(prefs: Preferences, slot: Slot): Slot {
  const history = prefs.histories[slot.type as EnduranceType];
  return slot.role === 'hard' && history && !history.regular
    ? { ...slot, role: 'easy', intensity: 'ENDURANCE' }
    : slot;
}

/**
 * A triathlete's brick (ADR-208): in the build and peak phases, a short easy run straight off the
 * long ride — the one thing a triathlon asks that no single session trains. Not for a novice, a
 * sore running zone, a reduced capacity or a day kept short.
 */
function brickRun(input: Engine, slots: Slot[], endurance: readonly EnduranceType[]): Slot[] {
  const { prefs } = input;
  const ride = slots.find((slot) => slot.role === 'long' && slot.type === 'BIKE');
  const due =
    (input.gate.practicedSports as readonly string[]).includes('triathlon') &&
    (input.phase === 'BUILD' || input.phase === 'PEAK') &&
    prefs.rules.brickRunMin > 0 &&
    prefs.capacity === 'FULL' &&
    endurance.includes('RUN') &&
    !zoneLoaded(prefs, 'RUN');
  if (!ride || !due || ride.day.reduced || !ride.day.usable.has('RUN')) {
    return [];
  }
  ride.brick = `brick-${ride.day.offset}`;
  return [
    {
      day: ride.day,
      role: 'easy',
      type: 'RUN',
      intensity: 'ENDURANCE',
      best: false,
      cap: prefs.rules.brickRunMin,
      brick: ride.brick,
      extra: 'brick-run',
    },
  ];
}

/**
 * Second sessions (ADR-208): short and easy, on the hard days first — hard days hard, easy days
 * easy — then on the strength days. In another sport when the athlete has one, the same otherwise.
 */
function doubles(
  input: Engine,
  slots: readonly Slot[],
  count: number,
  endurance: readonly EnduranceType[],
  deficit: (type: EnduranceType) => number,
): Slot[] {
  const order: SessionRole[] = ['hard', 'strength', 'easy'];
  const hosts = slots
    .filter((slot) => order.includes(slot.role) && !slot.day.reduced && !slot.brick)
    .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.day.offset - b.day.offset);
  const added: Slot[] = [];
  for (const host of hosts) {
    if (added.length >= count) {
      break;
    }
    const fit = endurance.filter(
      (type) => host.day.usable.has(type) && !zoneLoaded(input.prefs, type),
    );
    const [type] = [...fit].sort(
      (a, b) => Number(a === host.type) - Number(b === host.type) || deficit(b) - deficit(a),
    );
    if (type) {
      added.push({
        day: host.day,
        role: 'recovery',
        type,
        intensity: 'RECOVERY',
        best: false,
        extra: 'double',
      });
    }
  }
  return added;
}

/**
 * The shortest a session runs for this athlete: a lighter level's long ride is not ninety minutes.
 * Without it a small week could not hold its sessions and lost them one by one (ADR-208).
 */
function levelFloor(prefs: Preferences, slot: Slot): number {
  const role =
    slot.role === 'long' || slot.role === 'hard' || slot.role === 'recovery' ? slot.role : 'easy';
  const [min] = BOUNDS[slot.type as EnduranceType][role];
  const scaled = Math.round((min * Math.min(1, prefs.rules.lengthScale)) / 5) * 5;
  return Math.max(15, Math.min(scaled, slot.cap ?? scaled));
}

/** The longest a session runs for this athlete: the race's cap, a pain's, and the level's. */
function levelCap(prefs: Preferences, slot: Slot): number {
  const type = slot.type as EnduranceType;
  const role =
    slot.role === 'long' || slot.role === 'hard' || slot.role === 'recovery' ? slot.role : 'easy';
  const [min, max] = BOUNDS[type][role];
  const byLevel = Math.max(min, Math.round((max * prefs.rules.lengthScale) / 5) * 5);
  return Math.min(
    slot.cap ?? Infinity,
    byLevel,
    type === 'RUN' ? prefs.rules.longRunMax : Infinity,
    prefs.sessionMax[type] ?? Infinity,
    zoneLoaded(prefs, type) ? PAIN_SESSION_MAX : Infinity,
    zoneEasing(prefs, type) ? EASING_LONG_MAX : Infinity,
  );
}

/**
 * Which session of the rotation each strength day holds (ADR-207, ADR-233). A day apart from the
 * others takes the whole body, the legs or the upper body in turn; two days running split legs and
 * upper body, never the same muscles twice; the eve of a hard or long session leaves the legs out.
 */
function strengthFocuses(prefs: Preferences, slots: readonly Slot[]): Map<Slot, StrengthFocus> {
  const turn: StrengthFocus[] = prefs.strengthOnly ? ['lower', 'upper', 'full'] : ['full', 'upper'];
  const days = [...slots].sort((a, b) => a.day.offset - b.day.offset);
  const focuses = new Map<Slot, StrengthFocus>();
  days.forEach((slot, index) => {
    const touches = (other: Slot | undefined) =>
      other !== undefined && Math.abs(other.day.offset - slot.day.offset) <= 1;
    const before = touches(days[index - 1]) ? focuses.get(days[index - 1]) : undefined;
    if (slot.sparesLegs && before !== 'upper') {
      focuses.set(slot, 'upper');
    } else if (before || touches(days[index + 1])) {
      focuses.set(slot, before === 'lower' ? 'upper' : 'lower');
    } else {
      focuses.set(slot, turn[index % turn.length]);
    }
  });
  return focuses;
}

/**
 * What each strength or mobility day holds. Mobility alternates the hips and the spine. An athlete
 * of mobility alone gets range work on every day, and so does the week of a race.
 */
function rotated(input: Engine, slots: Slot[]): Slot[] {
  const { prefs } = input;
  const mobility: MobilityFocus[] = ['hips', 'spine'];
  const isRaceWeek = input.phase === 'RACE' && !prefs.strengthOnly;
  const isEve = (slot: Slot) =>
    slots.some(
      (other) =>
        (other.role === 'hard' || other.role === 'long') &&
        other.day.offset === slot.day.offset + 1,
    );
  // A week's only strength session keeps its legs: left out every week, they would never be loaded.
  const isOnly = slots.filter((slot) => slot.role === 'strength').length < 2;
  const marked = slots.map((slot) => {
    if (slot.role !== 'strength') {
      return slot;
    }
    // No lifting on a day kept short and easy either: the eve of a race.
    return prefs.mobilityOnly || slot.day.reduced || isRaceWeek
      ? { ...slot, role: 'mobility' as const }
      : { ...slot, sparesLegs: !isOnly && isEve(slot) };
  });
  const focuses = strengthFocuses(
    prefs,
    marked.filter((slot) => slot.role === 'strength'),
  );
  let mobilityIndex = 0;
  return marked.map((slot) => {
    if (slot.role === 'strength') {
      return { ...slot, focus: focuses.get(slot) };
    }
    if (slot.role === 'mobility') {
      return {
        ...slot,
        intensity: 'RECOVERY',
        focus: mobility[mobilityIndex++ % mobility.length],
      };
    }
    return slot;
  });
}

// ── Sizing ────────────────────────────────────────────────────────────────────

type Built = { slot: Slot; role: SessionRole; session: EngineSession };

function boundsOf(slot: Slot): [number, number] {
  const role =
    slot.role === 'long' || slot.role === 'hard' || slot.role === 'recovery' ? slot.role : 'easy';
  const [reference, max] = BOUNDS[slot.type as EnduranceType][role];
  const min = slot.floor ?? reference;
  // The slot's cap already holds the level's ceiling, which an elite's passes the reference.
  const top = slot.cap ?? max;
  const dayMax = Math.min(
    top,
    slot.day.maxMinutes ?? top,
    slot.day.reduced ? REDUCED_DAY_MAX : top,
    slot.day.transition ? longestOn(slot.day.transition, slot.type) : top,
    slot.day.length === 'short' ? SHORT_DAY_MAX : top,
  );
  return [Math.min(min, dayMax), dayMax];
}

/** The bouts of a sport the athlete cannot yet hold twenty minutes; null when they can. */
function boutOf(prefs: Preferences, type: ActivityType): number | null {
  if (type === 'RUN') {
    return prefs.runWalkBout;
  }
  return type === 'SWIM' ? prefs.swimBout : null;
}

function enduranceBuilt(input: Engine, slot: Slot, minutes: number, rationale?: string): Built {
  const type = slot.type as EnduranceType;
  const pool = type === 'SWIM' ? input.prefs.poolLengthM : null;
  const bout = PLAN_GATE_HIGH_INTENSITY.has(slot.intensity) ? null : boutOf(input.prefs, type);
  const { prescription, load } = remembered(
    input.memo,
    `${type}:${minutes}:${slot.intensity}`,
    () => {
      const written = {
        ...(bout
          ? (type === 'RUN' ? runWalkSession : swimBoutsSession)(minutes, bout)
          : enduranceSession(type, minutes, slot.intensity, input.prefs.rules)),
        ...(pool ? { poolLengthM: pool } : {}),
      };
      return { prescription: written, load: prescriptionLoad(written) };
    },
  );
  return {
    slot,
    role: slot.role,
    session: {
      dayOffset: slot.day.offset,
      startTime: null,
      type,
      intensity: slot.intensity,
      title:
        slot.extra === 'brick-run'
          ? extraCopy(input.locale).brickRun
          : bout
            ? (type === 'RUN' ? runWalkTitle : swimBoutsTitle)(input.locale, prescription)
            : sessionTitle({
                locale: input.locale,
                type,
                role: slot.role,
                intensity: slot.intensity,
                repeats: repeatLabel(prescription),
              }),
      durationMin: minutes,
      load,
      ...(slot.brick ? { brick: slot.brick } : {}),
      rationale:
        rationale ??
        extraRationale(input, slot) ??
        sessionRationale({
          locale: input.locale,
          role: slot.role,
          intensity: slot.intensity,
          bestAdherence: slot.best,
        }),
      endurancePrescription: prescription,
    },
  };
}

function extraRationale(input: Engine, slot: Slot): string | undefined {
  const copy = extraCopy(input.locale);
  if (slot.extra === 'brick-run') {
    return copy.brickWhy;
  }
  return slot.extra === 'double' ? copy.doubleWhy : undefined;
}

/** What the strength session is built from: the place, the gear, the loads lifted, the zones. */
function strengthAthlete(input: Engine): StrengthAthlete {
  const { venue, zones, easing, rules, level } = input.prefs;
  const practiced = input.gate.practicedSports as readonly string[];
  const lifted = input.profile?.liftDays ?? bestsAsDays(input);
  return {
    venue: venue ?? null,
    owned: input.profile?.ownedEquipment ?? [],
    maxDumbbellKg: input.profile?.maxDumbbellKg,
    log: strengthLog(lifted),
    zones,
    easing,
    isNovice: level === 'novice',
    setsDelta: rules.strengthSets,
    extras: rules.strengthExtras,
    runs: practiced.includes('run') || practiced.includes('triathlon'),
    noJumps: input.gate.healthLimits?.noJumps === true,
    noLoadedHinge: input.gate.healthLimits?.noLoadedHinge === true,
    stretchesApart: input.profile?.stretchesApart === true,
  };
}

/** Without the days themselves, the Gate's bests say what the athlete can lift, not when. */
function bestsAsDays(input: Engine): LiftDay[] {
  return Object.entries(input.gate.strengthBestKg ?? {}).map(([exercise, weightKg]) => ({
    date: dayKey(addDays(input.start, -DAYS_BEFORE_UNDATED)),
    exercise,
    exerciseCatalogId: null,
    sets: 1,
    reps: 1,
    weightKg,
    durationSec: null,
    rpe: null,
  }));
}
/** Older than any load kept: an undated best opens the gym, it does not set a load. */
const DAYS_BEFORE_UNDATED = 365;

/** Past an hour a strength session takes from the endurance it serves. */
const STRENGTH_MAX_MINUTES = 60;

/** `reserved`: minutes a programme's exercises take of the session (ADR-232). */
function athleteStrength(
  input: Engine,
  slot: Slot,
  focus: StrengthFocus,
  reserved: number,
): EngineStrengthSet[] {
  return buildStrengthSession(
    {
      focus,
      dose: strengthDose(input.gate, input.start, input.phase),
      sparesLegs: slot.sparesLegs ?? false,
      addsLegs: !input.prefs.strengthOnly,
      start: input.start,
      maxMinutes: Math.min(slot.day.maxMinutes ?? Infinity, STRENGTH_MAX_MINUTES) - reserved,
      locale: input.locale,
    },
    strengthAthlete(input),
    strengthMinutes,
  );
}

function strengthBuilt(input: Engine, slot: Slot, role: 'strength' | 'mobility'): Built {
  const { focus, sparesLegs, day } = slot;
  const key = `${role}:${focus}:${!!sparesLegs}:${day.maxMinutes}`;
  const { session } = remembered(input.memo, key, () => strengthWritten(input, slot, role));
  return { slot, role, session: { ...session, dayOffset: day.offset } };
}

function strengthWritten(input: Engine, slot: Slot, role: 'strength' | 'mobility'): Built {
  const { focus } = slot;
  const mobilityFocus: MobilityFocus = focus === 'spine' ? 'spine' : 'hips';
  const strengthFocus: StrengthFocus = focus === 'lower' || focus === 'upper' ? focus : 'full';
  const added = programmeSets(input.gate.trainingZones ?? [], {
    role,
    now: input.gate.now ?? input.start,
    locale: input.locale,
    gear: strengthGearOf({
      strengthVenue: input.prefs.venue ?? null,
      owned: input.profile?.ownedEquipment ?? [],
    }),
  });
  const own =
    role === 'mobility'
      ? mobilitySession(mobilityFocus)
      : athleteStrength(input, slot, strengthFocus, strengthMinutes(added));
  // The session may already hold a programme's exercise: it is done once.
  const held = new Set(own.map((set) => movementKey(set.exercise)));
  const sets = withProgrammes(
    own,
    added.filter((set) => !held.has(movementKey(set.exercise, set.exerciseCatalogId))),
  );
  const minutes = strengthMinutes(sets);
  return {
    slot,
    role,
    session: {
      dayOffset: slot.day.offset,
      startTime: null,
      type: 'STRENGTH',
      intensity: role === 'mobility' ? 'RECOVERY' : 'ENDURANCE',
      title: sessionTitle({
        locale: input.locale,
        type: 'STRENGTH',
        role,
        intensity: 'ENDURANCE',
        repeats: null,
        focus: role === 'mobility' ? mobilityFocus : strengthFocus,
      }),
      durationMin: minutes,
      load: role === 'mobility' ? Math.round(strengthLoad(minutes) / 2) : strengthLoad(minutes),
      rationale: sessionRationale({
        locale: input.locale,
        role,
        intensity: 'ENDURANCE',
        bestAdherence: false,
      }),
      strengthPrescription: { sets },
    },
  };
}

/** Minutes that make a session carry `want` load, inside its bounds. */
function minutesFor(input: Engine, slot: Slot, want: number): number {
  const probe = prescriptionLoad(
    enduranceSession(slot.type as EnduranceType, 60, slot.intensity, input.prefs.rules),
  );
  const [min, max] = boundsOf(slot);
  return Math.min(max, Math.max(min, round5((60 * want) / Math.max(1, probe))));
}

/**
 * Shares the endurance budget by role, then spreads what the bounds refused over the sessions
 * still free to move, three times at most.
 */
/** `easyMinutes`: easy time the week holds beside these sessions (a hike), for 80/20. */
function sizeSessions(
  input: Engine,
  slots: readonly Slot[],
  target: number,
  easyMinutes = 0,
): Built[] {
  const fixed = slots
    .filter((slot) => slot.role === 'strength' || slot.role === 'mobility')
    .map((slot) => strengthBuilt(input, slot, slot.role as 'strength' | 'mobility'));
  const moving = slots.filter((slot) => isEndurance(slot.type));
  const budget = Math.max(0, target - fixed.reduce((sum, b) => sum + b.session.load, 0));
  const weight = moving.reduce((sum, slot) => sum + ROLE_WEIGHT[slot.role], 0) || 1;
  const capped = (slot: Slot, want: number) => Math.min(want, (ROLE_CAP[slot.role] ?? 1) * target);
  let wants = moving.map((slot) => capped(slot, (budget * ROLE_WEIGHT[slot.role]) / weight));
  let built = moving.map((slot, i) =>
    enduranceBuilt(input, slot, minutesFor(input, slot, wants[i])),
  );
  for (let pass = 0; pass < 3; pass += 1) {
    const total = built.reduce((sum, b) => sum + b.session.load, 0);
    const free = built.filter((b) => {
      const [min, max] = boundsOf(b.slot);
      return b.session.durationMin > min && b.session.durationMin < max;
    });
    if (free.length === 0 || Math.abs(budget - total) <= budget * 0.05) {
      break;
    }
    const freeLoad = free.reduce((sum, b) => sum + b.session.load, 0) || 1;
    const factor = Math.max(0.5, Math.min(2, (budget - total + freeLoad) / freeLoad));
    wants = built.map((b, i) =>
      free.includes(b) ? capped(b.slot, b.session.load * factor) : wants[i],
    );
    built = moving.map((slot, i) =>
      free.includes(built[i])
        ? enduranceBuilt(input, slot, minutesFor(input, slot, wants[i]))
        : built[i],
    );
  }
  built = withQualityDose(input, built);
  built = polarized(input, built, easyMinutes);
  built = withRaceEffort(input, withALongOne(input, built), easyMinutes);
  built = filled(input, built, budget);
  // By day, the day's first session before its brick run or its second session.
  return [...built, ...fixed].sort(
    (a, b) =>
      a.session.dayOffset - b.session.dayOffset || Number(!!a.slot.extra) - Number(!!b.slot.extra),
  );
}

/** Work above endurance in a built session's steps, in minutes. */
function workOf(b: Built): number {
  return (b.session.endurancePrescription?.blocks ?? []).reduce(
    (sum, block) =>
      sum +
      (block.times ?? 1) *
        block.steps
          .filter(
            (step) => step.kind === 'interval' && PLAN_GATE_HIGH_INTENSITY.has(step.effort ?? ''),
          )
          .reduce((inner, step) => inner + step.minutes, 0),
    0,
  );
}

/** Half of the way from the least dose to the most is walked along a phase. */
const DOSE_GROWTH = 0.5;
/** What sessions that felt too light add, of the same way. */
const LIGHT_STEP = 0.3;

/** How far into its phase the week is, 0 to 1; 0 without a season. */
function phaseProgress(input: Engine): number {
  const { planWeeks } = input.gate;
  const at = planWeeks.findIndex((week) => weekKey(week.weekStart) === weekKey(input.start));
  if (at < 0) {
    return 0;
  }
  const isOther = (week: { phase: PlanPhase }) => week.phase !== planWeeks[at].phase;
  const first = planWeeks.slice(0, at).findLastIndex(isOther) + 1;
  const after = planWeeks.slice(at).findIndex(isOther);
  const last = after < 0 ? planWeeks.length - 1 : at + after - 1;
  return last > first ? (at - first) / (last - first) : 0;
}

/**
 * Minutes of work a hard session holds, least and most: more as the phase goes on, and moved by how
 * the sport's last hard sessions felt (ADR-229). The same dose all season trained nothing new.
 */
function doseOf(input: Engine, slot: Slot): readonly [number, number] | undefined {
  const { rules } = input.prefs;
  const dose = rules.dose[slot.intensity as keyof typeof rules.dose];
  if (!dose) {
    return undefined;
  }
  const [least, most] = dose;
  const bias = effortBias(input.profile?.feltEfforts ?? [], slot.type as EnduranceType);
  if (bias === 'heavy') {
    return [Math.round(least * 0.8), Math.round((least + most) / 2)];
  }
  const step = DOSE_GROWTH * phaseProgress(input) + (bias === 'light' ? LIGHT_STEP : 0);
  return [Math.round(least + (most - least) * step), most];
}

/**
 * A hard session holds the work its effort needs for this athlete — four repeats of eight minutes at
 * threshold for a trained runner, not two (ADR-205) — as far as the day's time allows.
 */
function withQualityDose(input: Engine, built: Built[]): Built[] {
  const { rules } = input.prefs;
  return built.map((b) => {
    const dose = doseOf(input, b.slot);
    if (b.role !== 'hard' || !dose) {
      return b;
    }
    const [floor, ceiling] = dose;
    const type = b.slot.type as EnduranceType;
    const [min, max] = boundsOf(b.slot);
    const work = workOf(b);
    // Up to the floor when short of it, down to the ceiling when past it; the day's time decides.
    const wanted =
      work < floor
        ? minutesForWork(type, b.slot.intensity, floor, 'ceil', rules)
        : work > ceiling
          ? minutesForWork(type, b.slot.intensity, ceiling, 'floor', rules)
          : null;
    if (!wanted) {
      return b;
    }
    const minutes = Math.max(min, Math.min(Math.ceil(wanted / 5) * 5, max));
    const isLight = effortBias(input.profile?.feltEfforts ?? [], type) === 'light';
    const why = isLight ? moreWorkRationale(input.locale) : b.session.rationale;
    return minutes === b.session.durationMin ? b : enduranceBuilt(input, b.slot, minutes, why);
  });
}

/**
 * Most of the time easy: when the hard work passes a fifth of the week's endurance time, the
 * shortest hard session becomes easy volume — one real session beats two short ones.
 */
function polarized(input: Engine, built: Built[], easyMinutes: number): Built[] {
  let week = trimmedToFloors(input, built);
  for (;;) {
    const total = week.reduce((sum, b) => sum + b.session.durationMin, easyMinutes);
    const work = week.reduce((sum, b) => sum + workOf(b), 0);
    const hard = week.filter((b) => b.role === 'hard').sort((a, b) => workOf(a) - workOf(b));
    // The week keeps one quality session whatever its volume; « intensive » allows a quarter.
    if (total < 120 || work <= total * intensityShare(input, total) || hard.length <= 1) {
      return week;
    }
    const [shortest] = hard;
    const easy = enduranceBuilt(
      input,
      { ...shortest.slot, role: 'easy', intensity: 'ENDURANCE' },
      shortest.session.durationMin,
    );
    week = week.map((b) => (b === shortest ? easy : b));
  }
}

/**
 * Before a quality session is given up for 80/20, each is brought down to the least work that
 * still trains its effort (ADR-207): two real sessions at their floor beat one at its ceiling.
 */
function trimmedToFloors(input: Engine, built: Built[]): Built[] {
  const total = built.reduce((sum, b) => sum + b.session.durationMin, 0);
  const work = built.reduce((sum, b) => sum + workOf(b), 0);
  if (total < 120 || work <= total * intensityShare(input, total)) {
    return built;
  }
  const { rules } = input.prefs;
  return built.map((b) => {
    const dose = rules.dose[b.slot.intensity as keyof typeof rules.dose];
    if (b.role !== 'hard' || !dose || workOf(b) <= dose[0]) {
      return b;
    }
    const type = b.slot.type as EnduranceType;
    const wanted = minutesForWork(type, b.slot.intensity, dose[0], 'ceil', rules);
    const [min, max] = boundsOf(b.slot);
    // The session keeps its length: the work shrinks, the easy running around it grows. Never past
    // its bounds: a capped run (a pain, the athlete's own longest, ADR-217) stays capped.
    const minutes = Math.min(
      max,
      Math.max(min, Math.ceil((wanted ?? b.session.durationMin) / 5) * 5),
    );
    const trimmed = enduranceBuilt(input, b.slot, minutes, b.session.rationale);
    return workOf(trimmed) < workOf(b) ? trimmed : b;
  });
}

/** Up to five hours a week a quarter of the time may be hard, down to a fifth from eight. */
const HARD_SHARE = { most: 0.25, least: 0.2, from: 300, to: 480 };

/** The share of endurance time hard work may take, eased with the volume: a step lost sessions. */
export function intensityShare(input: WeekEngineInput, weekMinutes: number): number {
  if (input.gate.declaredWeek?.intensity === 'max') {
    return HARD_SHARE.most;
  }
  const over = (weekMinutes - HARD_SHARE.from) / (HARD_SHARE.to - HARD_SHARE.from);
  const share = HARD_SHARE.most - (HARD_SHARE.most - HARD_SHARE.least) * over;
  return Math.min(HARD_SHARE.most, Math.max(HARD_SHARE.least, share));
}

/** Under this share of its load, a week is short of what it was sized for. */
const FILLED_FROM = 0.97;

/**
 * What the trims took off goes back into the easy outings (ADR-229). Each rule only ever shortens:
 * a week came out a little under its load, the next was sized on it, and the load slid away.
 */
function filled(input: Engine, built: Built[], budget: number): Built[] {
  const long = built.find((b) => b.role === 'long');
  const longest = long ? Math.floor(long.session.durationMin / 1.35 / 5) * 5 : Infinity;
  let week = built;
  for (const easy of built.filter((b) => b.role === 'easy' && !b.slot.extra)) {
    const missing = budget - week.reduce((sum, b) => sum + b.session.load, 0);
    if (missing <= budget * (1 - FILLED_FROM)) {
      return week;
    }
    const { durationMin, load } = easy.session;
    const [, most] = boundsOf(easy.slot);
    const minutes = Math.min(most, longest, round5((durationMin * (load + missing)) / load));
    if (minutes > durationMin) {
      const longer = enduranceBuilt(input, easy.slot, minutes, easy.session.rationale);
      week = week.map((b) => (b === easy ? longer : b));
    }
  }
  return week;
}

/** Share of a long outing its race-effort blocks take, at most. */
const RACE_EFFORT_SHARE = 0.35;

/**
 * Every other week of the last months, the long outing holds the race's effort (ADR-229), in what
 * the week still allows of hard work: the quality sessions keep theirs.
 */
function withRaceEffort(input: Engine, built: Built[], easyMinutes: number): Built[] {
  const { prefs, phase } = input;
  const due =
    prefs.heldRace &&
    !isBack(input) &&
    (phase === 'BUILD' || phase === 'PEAK') &&
    prefs.capacity === 'FULL' &&
    !input.gate.medicalClearanceOwed &&
    weekIndexOf(input.start) % 2 === 0;
  // The race's runners and riders take turns when a week holds a long one of each.
  const longs = built.filter(
    (b) => b.role === 'long' && !zoneLoaded(prefs, b.slot.type as EnduranceType),
  );
  const long = longs[Math.floor(weekIndexOf(input.start) / 2) % Math.max(1, longs.length)];
  if (!due || !long) {
    return built;
  }
  const total = built.reduce((sum, b) => sum + b.session.durationMin, easyMinutes);
  const left = total * intensityShare(input, total) - built.reduce((sum, b) => sum + workOf(b), 0);
  const minutes = long.session.durationMin;
  const prescription = longWithRaceEffort(
    long.slot.type as EnduranceType,
    minutes,
    Math.min(left, minutes * RACE_EFFORT_SHARE),
  );
  if (!prescription) {
    return built;
  }
  const session = {
    ...long.session,
    load: prescriptionLoad(prescription),
    endurancePrescription: { ...long.session.endurancePrescription, ...prescription },
    rationale: longRaceRationale(input.locale, repeatLabel(prescription)!),
  };
  return built.map((b) => (b === long ? { ...b, session } : b));
}

/** The long session clearly the longest: easy outings stop short of it (ADR-205). */
function withALongOne(input: Engine, built: Built[]): Built[] {
  const long = built.find((b) => b.role === 'long');
  if (!long) {
    return built;
  }
  const ceiling = Math.floor(long.session.durationMin / 1.35 / 5) * 5;
  const shortened = built.map((b) => {
    if (b.role !== 'easy' && b.role !== 'recovery') {
      return b;
    }
    const [min] = boundsOf(b.slot);
    const minutes = Math.max(min, Math.min(b.session.durationMin, ceiling));
    return minutes === b.session.durationMin
      ? b
      : enduranceBuilt(input, b.slot, minutes, b.session.rationale);
  });
  // Nor does it take over the week.
  const others = shortened
    .filter((b) => b !== long)
    .reduce((sum, b) => sum + b.session.durationMin, 0);
  const share = longShareCap(shortened.length);
  const most = Math.floor((share * others) / (1 - share) / 5) * 5;
  const [min] = boundsOf(long.slot);
  if (long.session.durationMin <= most) {
    return shortened;
  }
  if (most >= min) {
    return shortened.map((b) =>
      b === long ? enduranceBuilt(input, b.slot, most, b.session.rationale) : b,
    );
  }
  // The long one is at its floor: the easy outings grow instead, staying short of it.
  const wanted = Math.ceil((long.session.durationMin * (1 - share)) / share) - others;
  const easy = shortened.filter((b) => b.role === 'easy' || b.role === 'recovery');
  const each = easy.length > 0 ? Math.ceil(wanted / easy.length / 5) * 5 : 0;
  return shortened.map((b) => {
    if (!easy.includes(b)) {
      return b;
    }
    const [, max] = boundsOf(b.slot);
    const minutes = Math.min(max, ceiling, b.session.durationMin + each);
    return minutes > b.session.durationMin
      ? enduranceBuilt(input, b.slot, minutes, b.session.rationale)
      : b;
  });
}

// ── Hike ──────────────────────────────────────────────────────────────────────

/** The hike's length by level: time on the feet grows with the engine it rests on. */
const HIKE_MINUTES: Record<AthleteLevel, number> = {
  novice: 90,
  intermediate: 120,
  advanced: 150,
  elite: 180,
};
const HIKE_MIN = 60;
/** The planned load of a hike a minute, as Plan estimates it (`PLANNED_LOAD_FACTOR`). */
const HIKE_LOAD_PER_MIN = 0.8;
const WEEKEND = new Set([0, 6]);

/**
 * A hiker's week holds one easy hike (ADR-211): on a weekend day with no endurance session (a
 * strength one may stay at a level that takes two sessions a day), else a free day that is not short, on a day no trip or declared plan
 * narrows, and only in a week that keeps two days without a session; never in a taper or race week, with
 * a pain on the legs, or when the athlete's conditions hold back training. It comes after the week
 * is settled; its load is set aside before the other sessions are sized, and the Gate still takes
 * it or it is shortened step by step down to an hour: the hike never displaces a session.
 */
type HikePlan = { day: Day; minutes: number };

/** The hike's day and length, read from the slots before the week is sized, or null. */
function hikeOf(input: Engine, open: readonly Day[], slots: readonly Slot[]): HikePlan | null {
  const { prefs } = input;
  const practiced = input.gate.practicedSports as readonly string[];
  if (
    !practiced.includes('hike') ||
    (input.phase !== null && LIGHT_PHASES.has(input.phase)) ||
    prefs.capacity !== 'FULL' ||
    zoneLoaded(prefs, 'RUN')
  ) {
    return null;
  }
  // A day with no endurance session: strength or mobility beside a hike is fine.
  const moving = new Set(slots.filter((s) => isEndurance(s.type)).map((s) => s.day.offset));
  const taken = new Set(slots.map((s) => s.day.offset));
  const free = open.filter(
    (day) => day.anySport && !moving.has(day.offset) && !day.reduced && day.length !== 'short',
  );
  // Beside a strength session it is a second session of the day: only for a level that takes them.
  const sharing = prefs.rules.maxDoubles > 0;
  const day =
    free.find((d) => WEEKEND.has(d.weekday) && !taken.has(d.offset)) ??
    (sharing ? free.find((d) => WEEKEND.has(d.weekday)) : undefined) ??
    free.find((d) => !taken.has(d.offset));
  if (!day) {
    return null;
  }
  const room = Math.min(longestFree(day.free) ?? Infinity, day.maxMinutes ?? Infinity);
  const minutes = round5(Math.min(HIKE_MINUTES[prefs.level], room));
  return minutes >= HIKE_MIN ? { day, minutes } : null;
}

const hikeLoad = (minutes: number) => Math.round(minutes * HIKE_LOAD_PER_MIN);

/** The hike on its day, the longest the Gate takes, down to an hour; never in a session's place. */
function withAHike(input: Engine, hike: HikePlan | null, built: Built[]): Built[] {
  if (!hike) {
    return built;
  }
  const { day } = hike;
  // The week keeps two days without a session: a hike is not a seventh training day.
  const busy = new Set([...built.map((b) => b.session.dayOffset), day.offset]);
  if (busy.size > input.days - 2) {
    return built;
  }
  const copy = extraCopy(input.locale);
  for (const minutes of [hike.minutes, hike.minutes * 0.75, hike.minutes * 0.5, HIKE_MIN].map(
    round5,
  )) {
    if (minutes < HIKE_MIN) {
      break;
    }
    const session: Built = {
      slot: { day, role: 'easy', type: 'HIKE', intensity: 'ENDURANCE', best: false },
      role: 'easy',
      session: {
        dayOffset: day.offset,
        startTime: startTimeFor(
          day.free,
          minutes,
          false,
          input.prefs.bedtimeMin,
          usualOn(input, day, 'HIKE'),
        ),
        type: 'HIKE',
        intensity: 'ENDURANCE',
        title: copy.hike,
        durationMin: minutes,
        load: hikeLoad(minutes),
        rationale: copy.hikeWhy,
      },
    };
    const week = [...built, session];
    const result = evaluate(input, week);
    const accepted =
      result.sessions.every((s) => s.status !== 'REJECTED') &&
      !result.planLevelFindings.some((f) => f.ruleCode === 'WEEKLY_LOAD_EXCEEDED');
    if (accepted) {
      return week.sort((a, b) => a.session.dayOffset - b.session.dayOffset);
    }
  }
  return built;
}

// ── Gate ──────────────────────────────────────────────────────────────────────

function proposalOf(input: Engine, session: EngineSession): GateProposal {
  return {
    sessionId: null,
    action: 'ADD',
    date: dayKey(addDays(input.start, session.dayOffset)),
    startTime: null,
    type: session.type,
    intensity: session.intensity,
    durationMin: session.durationMin,
    load: session.load,
    title: session.title,
    strengthPrescription: session.strengthPrescription ?? null,
    endurancePrescription: session.endurancePrescription ?? null,
    rationale: session.rationale,
    brick: session.brick ?? null,
  };
}

function evaluate(input: Engine, built: readonly Built[]): GateResult {
  return evaluateForConstruction(
    input.planned,
    built.map((b) => proposalOf(input, b.session)),
  );
}

/** The session a rejection leaves: its lighter version, mobility for strength, or nothing. */
function settleRejected(
  input: Engine,
  built: Built,
  result: GateResult['sessions'][number],
): Built | null {
  const lighter = lighterProposal(result);
  if (lighter?.intensity && isEndurance(built.slot.type)) {
    const intensity = lighter.intensity === 'RACE' ? 'THRESHOLD' : lighter.intensity;
    const easyRole: SessionRole = intensity === 'RECOVERY' ? 'recovery' : 'easy';
    const role = PLAN_GATE_HIGH_INTENSITY.has(intensity) ? built.role : easyRole;
    return enduranceBuilt(
      input,
      { ...built.slot, intensity, role },
      built.session.durationMin,
      lighter.rationale ?? undefined,
    );
  }
  if (built.role === 'strength') {
    return strengthBuilt(input, built.slot, 'mobility');
  }
  return null;
}

/** Shorter endurance sessions, a tenth at a time, when the week passes the tolerated load. */
/** The order sessions give way when the week is over its load: what it misses least first. */
const GIVES_WAY: SessionRole[] = ['recovery', 'easy', 'mobility', 'strength', 'long', 'hard'];

function withoutEasiest(built: Built[]): Built[] {
  if (built.length <= 2) {
    return built;
  }
  // Easy volume first; then a second hard session before the strength or the long one: a week
  // keeps one quality session, its long one and its strength as long as it can.
  const spare = (['recovery', 'easy', 'mobility'] as SessionRole[]).find((candidate) =>
    built.some((b) => b.role === candidate),
  );
  const secondHard = built.filter((b) => b.role === 'hard').length > 1 ? 'hard' : undefined;
  const role = spare ?? secondHard ?? GIVES_WAY.find((c) => built.some((b) => b.role === c));
  const index = built.map((b) => b.role).lastIndexOf(role!);
  return built.filter((_, i) => i !== index);
}

/**
 * Shorter sessions when the week passes the tolerated load: volume goes first, as a coach cuts
 * it — the easy, recovery and long sessions — and the hard ones only once nothing else can.
 */
function lighten(input: Engine, built: Built[]): Built[] {
  const volume = shorten(input, built, (b) => b.role !== 'hard');
  return volume.some((b, i) => b !== built[i]) ? volume : shorten(input, built, () => true);
}

function shorten(input: Engine, built: Built[], which: (b: Built) => boolean): Built[] {
  return built.map((b) => {
    if (!isEndurance(b.slot.type) || !which(b)) {
      return b;
    }
    const [min] = boundsOf(b.slot);
    const minutes = Math.max(
      Math.min(min, b.session.durationMin),
      // By small steps: a fifth off at once to lose three percent left the week far under its load.
      Math.min(b.session.durationMin - 5, round5(b.session.durationMin * 0.9)),
    );
    return minutes === b.session.durationMin
      ? b
      : enduranceBuilt(input, b.slot, minutes, b.session.rationale);
  });
}

/** A recovery day whose eve lost its hard session reads as easy volume. */
/**
 * A long session the week could not make long (a reduced day, a capped zone, a short slot) is an
 * endurance session: under its sport's long floor (an hour running, an hour and a half riding) it
 * is neither called « sortie longue » nor counted as a key session (ADR-212).
 */
function relabelShortLongs(input: Engine, built: Built[]): Built[] {
  return built.map((b) => {
    if (b.role !== 'long' || !isEndurance(b.session.type)) {
      return b;
    }
    const [floor] = BOUNDS[b.session.type].long;
    if (b.session.durationMin >= floor) {
      return b;
    }
    const easy = { locale: input.locale, role: 'easy' as const, intensity: b.session.intensity };
    return {
      ...b,
      role: 'easy',
      session: {
        ...b.session,
        // A run-walk, or a swim by bouts, keeps them in its title (ADR-218, ADR-251).
        title: boutOf(input.prefs, b.session.type)
          ? b.session.title
          : sessionTitle({ ...easy, type: b.session.type, repeats: null }),
        rationale: sessionRationale({ ...easy, bestAdherence: false }),
      },
    };
  });
}

function relabelRecoveries(input: Engine, built: Built[]): Built[] {
  const hardDays = new Set(
    built
      .filter((b) => PLAN_GATE_HIGH_INTENSITY.has(b.session.intensity))
      .map((b) => b.session.dayOffset),
  );
  return built.map((b) =>
    b.role === 'recovery' && !b.slot.extra && !hardDays.has(b.session.dayOffset - 1)
      ? {
          ...b,
          role: 'easy',
          session: {
            ...b.session,
            rationale: sessionRationale({
              locale: input.locale,
              role: 'easy',
              intensity: 'ENDURANCE',
              bestAdherence: false,
            }),
          },
        }
      : b,
  );
}

function settleWithGate(input: Engine, sized: Built[]): Built[] {
  // A leg that found no room leaves, so the bricks are made whole again after the times.
  return wholeBricks(
    timed(
      input,
      wholeBricks(relabelShortLongs(input, relabelRecoveries(input, gatedWeek(input, sized)))),
    ),
  );
}

/** The hours the athlete started this sport at on such a day; a public holiday is a Sunday. */
function usualOn(input: Engine, day: Day, sport: string): readonly number[] {
  const usual = input.conditions?.usual;
  const isOff = WEEKEND.has(day.weekday) || (input.gate.publicHolidays ?? []).includes(day.date);
  return usual ? startsFor(isOff ? usual.weekend : usual.weekday, sport) : [];
}

/** A brick whose other leg left is a session like another. */
function wholeBricks(built: Built[]): Built[] {
  return built.flatMap((b) => {
    const { brick } = b.session;
    if (!brick || built.filter((other) => other.session.brick === brick).length > 1) {
      return [b];
    }
    // The run off the bike has no meaning without its ride; the ride stands alone.
    if (b.slot.extra === 'brick-run') {
      return [];
    }
    const session = { ...b.session };
    delete session.brick;
    return [{ ...b, session }];
  });
}

const HOURS_BETWEEN_SESSIONS = 4;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clockOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * Start times, a day at a time: the first session in the day's first free stretch that holds it;
 * a brick's run as its ride ends; a second session after the declared gap (four hours unsaid),
 * and not at all when the day has no room left for it.
 */
function timed(input: Engine, built: Built[]): Built[] {
  const gap = (input.gate.declaredWeek?.minHoursBetweenSessions ?? HOURS_BETWEEN_SESSIONS) * 60;
  const firstEnd = new Map<number, number | null>();
  return built.flatMap((b) => {
    const { free } = b.slot.day;
    const hard = PLAN_GATE_HIGH_INTENSITY.has(b.session.intensity);
    const at = (startTime: string | null) => [{ ...b, session: { ...b.session, startTime } }];
    if (!b.slot.extra) {
      const start = startTimeFor(
        free,
        b.session.durationMin,
        hard,
        input.prefs.bedtimeMin,
        usualOn(input, b.slot.day, b.session.type),
      );
      firstEnd.set(b.session.dayOffset, start ? minutesOf(start) + b.session.durationMin : null);
      return at(start);
    }
    const end = firstEnd.get(b.session.dayOffset) ?? null;
    if (end === null) {
      return at(null);
    }
    if (b.slot.extra === 'brick-run') {
      // The run starts as the ride ends, in the same free stretch, or there is no brick.
      const fits = (free ?? []).some(
        (slot) => end >= slot.start && end + b.session.durationMin <= slot.end,
      );
      return fits ? at(clockOf(end)) : [];
    }
    const room = (free ?? []).find(
      (slot) => slot.end - Math.max(slot.start, end + gap) >= b.session.durationMin,
    );
    return room ? at(clockOf(Math.max(room.start, end + gap))) : [];
  });
}

function gatedWeek(input: Engine, sized: Built[]): Built[] {
  let built = sized;
  for (let pass = 0; pass < GATE_PASSES && built.length > 0; pass += 1) {
    const result = evaluate(input, built);
    let changed = false;
    const next: Built[] = [];
    result.sessions.forEach((session, index) => {
      if (session.status !== 'REJECTED') {
        next.push(built[index]);
        return;
      }
      changed = true;
      const settled = settleRejected(input, built[index], session);
      if (settled) {
        next.push(settled);
      }
    });
    // A session the Gate softened is sized again with the others: the long one stays long.
    built = changed ? withALongOne(input, next) : next;
    if (result.planLevelFindings.some((f) => f.ruleCode === 'WEEKLY_LOAD_EXCEEDED')) {
      const lighter = lighten(input, built);
      const shortened = lighter.some((b, i) => b !== built[i]);
      // Every session at its floor and still over: one session less, easiest first, down to two.
      built = shortened ? lighter : withoutEasiest(built);
      changed = changed || shortened || built.length !== lighter.length;
    }
    if (!changed) {
      return built;
    }
  }
  // Whatever still fails after the passes leaves: the week never carries a rejection.
  const last = evaluate(input, built);
  return built.filter((_, index) => last.sessions[index]?.status !== 'REJECTED');
}
