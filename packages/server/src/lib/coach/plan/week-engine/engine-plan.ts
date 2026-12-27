import type { PlanPhase } from '@prisma/client';
import { addDays, format } from 'date-fns';
import type { AthleteSnapshot } from '@sharpit/app/athlete-state/snapshot';
import { normalizeAthleteEquipment } from '@sharpit/app/lib/equipment/parse';
import type { GateContext, GateRestriction } from '@sharpit/app/lib/plan-gate/types';
import { structuredRaceFromText } from '@sharpit/app/lib/goals/goal-race-projection';
import { parseGoalMetricConfig } from '@sharpit/app/lib/goals/goal-metric-config';
import { findRaceFormat } from '@sharpit/app/lib/goals/race-formats';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import { buildGoalsContext } from '@sharpit/server/lib/coach/context/coach-context-assembly';
import type { PlanFact } from '@sharpit/server/lib/coach/plan/plan-jobs';
import { createSourceTimer } from '@sharpit/server/lib/coach/context/source-timer';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { buildGateContext } from '@sharpit/server/lib/plan-gate/build-context';
import {
  getAthleteProfile,
  getGoals,
  getPlannedSessionsForCoach,
  getEnduranceLogForEngine,
  getFeltEfforts,
  getSpeedWorkDone,
} from '@sharpit/server/lib/queries';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';
import { computeTrainingLoad } from '@sharpit/server/lib/training/load/training-load';
import type { EngineProfile, WeekEngineInput } from './week-engine';
import { readClock, readRoughDays, readShortOfSleep, usualStarts } from './week-conditions';
import type { FeltEffort } from './felt-effort';
import { loadLiftDays, type LiftDay } from '@sharpit/server/lib/strength/exercise-history';
import { normalizeTrainingBackground } from '@sharpit/app/lib/training-background/types';
import {
  HISTORY_DAYS,
  recordedHistories,
  sportHistories,
  type SportHistories,
} from './sport-history';

/** Six weeks: long enough for three hard sessions of a sport, short enough to be today's form. */
const FELT_DAYS = 42;

const PLAN_PHASES: readonly PlanPhase[] = ['BASE', 'BUILD', 'PEAK', 'TAPER', 'RACE'];

function planPhaseOf(value: string | null | undefined): PlanPhase | null {
  return PLAN_PHASES.find((phase) => phase === value) ?? null;
}

type Profile = NonNullable<Awaited<ReturnType<typeof getAthleteProfile>>>;
type Goals = Awaited<ReturnType<typeof getGoals>>;

export type EngineReading = {
  input: WeekEngineInput;
  /** The Gate's reading, kept for the final check: the athlete is read once (ADR-202). */
  context: GateContext;
  snapshot: AthleteSnapshot;
  profile: Profile | null;
  facts: PlanFact[];
  /** How long each read took, in ms, for the generation's timing log. */
  timer: ReturnType<typeof createSourceTimer>;
};

const dayKey = (date: Date | string) =>
  typeof date === 'string' ? date.slice(0, 10) : format(date, 'yyyy-MM-dd');

/** A race as the engine reads it; one saved before its fields were structured says it in words. */
export function raceOf(goal: Goals[number]) {
  if (goal.discipline) {
    const { discipline, runM, bikeM, swimM } = goal;
    return { discipline, runM, bikeM, swimM };
  }
  const read = structuredRaceFromText(goal);
  const distances = read ? findRaceFormat(read.discipline, read.formatKey)?.distances : null;
  return {
    discipline: read?.discipline ?? null,
    runM: goal.runM ?? distances?.runM ?? null,
    bikeM: goal.bikeM ?? distances?.bikeM ?? null,
    swimM: goal.swimM ?? distances?.swimM ?? null,
  };
}

/** The race the season aims at: the one asked for, else priority A, else the next. */
function seasonGoal(goals: Goals, start: Date, goalId: string | null): EngineProfile['goal'] {
  const { primaryRace } = buildGoalsContext(goals, start);
  const goal =
    goals.find((g) => g.id === goalId && g.kind === 'RACE') ??
    goals.find(
      (g) =>
        primaryRace &&
        g.title === primaryRace.title &&
        g.targetDate &&
        dayKey(g.targetDate) === dayKey(primaryRace.date),
    );
  return goal ? { date: goal.targetDate ? dayKey(goal.targetDate) : null, ...raceOf(goal) } : null;
}

/** The figures onboarding offers, by the unit and the name they are saved under. */
const FIGURE_SPORTS: readonly (readonly [RegExp, NonNullable<EngineProfile['figureSport']>])[] = [
  [/\b(vma|mas)\b/i, 'RUN'],
  [/\bftp\b/i, 'BIKE'],
  [/nage libre|crawl|freestyle|\bcss\b/i, 'SWIM'],
  [/squat|développé|soulevé|traction|bench|deadlift|pull-?up/i, 'STRENGTH'],
];

/** The sport of the figure the athlete is after: it changed nothing in the week before. */
export function figureSportOf(goals: Goals): EngineProfile['figureSport'] {
  const figure = goals.find((goal) => goal.kind === 'METRIC' && !goal.achieved);
  if (!figure) {
    return null;
  }
  const config = parseGoalMetricConfig(figure.metricKey);
  const said = config && 'sport' in config ? config.sport : null;
  if (said === 'RUN' || said === 'BIKE' || said === 'SWIM' || said === 'STRENGTH') {
    return said;
  }
  return FIGURE_SPORTS.find(([name]) => name.test(figure.title))?.[1] ?? null;
}

function engineProfile(
  profile: Profile | null,
  goal: EngineProfile['goal'],
  figureSport: EngineProfile['figureSport'],
  focus: string | null,
  practice: {
    histories: SportHistories;
    feltEfforts: FeltEffort[];
    liftDays: LiftDay[];
    speed: EngineProfile['speed'];
  },
): EngineProfile {
  const equipment = normalizeAthleteEquipment(profile?.equipment ?? null);
  return {
    birthDate: profile?.birthDate ? dayKey(profile.birthDate) : null,
    strengthVenue: equipment.strengthVenue,
    ownedEquipment: equipment.owned,
    thresholds: {
      run: Boolean(profile?.runThresholdPaceSecPerKm || profile?.lthr || profile?.maxHr),
      bike: Boolean(profile?.ftpW || profile?.lthr || profile?.maxHr),
      swim: Boolean(profile?.swimCssSecPer100m || profile?.maxHr),
    },
    defaultPoolLengthM: profile?.defaultPoolLengthM ?? null,
    bedtimeMin: profile?.sleepBedtimeTargetMin ?? null,
    goal,
    figureSport,
    focus,
    ...practice,
    background: normalizeTrainingBackground(profile?.trainingBackground ?? null),
  };
}

/** What the athlete sees the week was read from: only what is there. */
function readFacts(input: {
  context: GateContext;
  snapshot: AthleteSnapshot;
  start: Date;
  days: number;
  goal: { title: string; date: string } | null;
  targetLoad: number | null;
}): PlanFact[] {
  const { context, start, days } = input;
  const window = { startDate: dayKey(start), endDate: dayKey(addDays(start, days - 1)) };
  const facts: PlanFact[] = [];
  const load = computeTrainingLoad([...context.dailyTrainingStress], context.now).weeklyLoad;
  if (load > 0) {
    facts.push({ kind: 'load', value: load });
  }
  const readiness = input.snapshot.recovery?.readinessScore;
  if (typeof readiness === 'number') {
    facts.push({ kind: 'recovery', value: Math.round(readiness) });
  }
  const busy = new Set(
    (context.busyBlocks ?? [])
      .map((block) => block.dayKey)
      .filter((day) => day >= window.startDate && day <= window.endDate),
  );
  if (busy.size > 0) {
    facts.push({ kind: 'busy_days', value: busy.size });
  }
  for (const zone of context.trainingZones ?? []) {
    const label = zone.title ?? zone.label;
    if (zone.affectsTraining && !zone.resolvedAt && label) {
      facts.push({ kind: 'zone', label });
    }
  }
  for (const restriction of context.restrictions ?? []) {
    const label = restriction.label ?? restriction.locationLabel;
    if (label && travelRangesOverlap(restriction, window)) {
      facts.push({ kind: 'travel', label });
    }
  }
  if (input.goal) {
    const daysToGo = (new Date(`${input.goal.date}T00:00:00`).getTime() - start.getTime()) / 864e5;
    facts.push({ kind: 'goal', label: input.goal.title, value: Math.round(daysToGo) });
  }
  if (input.targetLoad !== null) {
    facts.push({ kind: 'target_load', value: Math.round(input.targetLoad) });
  }
  return facts;
}

/**
 * Everything the engine reads, in one parallel pass: the Gate's reading of the athlete (on their
 * last confident day), their profile, races and the sessions they kept. No coach context: it was
 * the prompt's, and most of the wait (ADR-202).
 */
export async function readAthleteForWeek(
  athleteId: string,
  request: {
    start: Date;
    days: number;
    asked: readonly GateRestriction[];
    targetLoad: number | null;
    phase: string | null | undefined;
    focus: string | null | undefined;
    goalId: string | null | undefined;
    /** The week is lived, not only judged: the nights before it and its sky are read. */
    isLived?: boolean;
  },
): Promise<EngineReading> {
  const now = new Date();
  const { start, days } = request;
  const timer = createSourceTimer();
  const [
    { context, snapshot },
    history,
    profile,
    goals,
    logged,
    felt,
    liftDays,
    shortOfSleep,
    rough,
    clock,
  ] = await Promise.all([
    timer.time(
      'gateContext',
      buildGateContext({
        athleteId,
        trainingDayId: computeTrainingDayId(start > now ? now : start),
        proposals: [],
        goalId: request.goalId,
        planWindow: { start, days },
        asked: [...request.asked],
        now,
        restedReading: true,
        timer,
      }),
    ),
    timer.time(
      'history',
      getPlannedSessionsForCoach(athleteId, {
        from: addDays(start, -HISTORY_DAYS),
        to: addDays(start, -1),
      }),
    ),
    timer.time('engineProfile', getAthleteProfile(athleteId)),
    timer.time('goals', getGoals(athleteId)),
    timer.time(
      'sessions',
      getEnduranceLogForEngine(athleteId, addDays(start, -HISTORY_DAYS), start),
    ),
    timer.time('feltEfforts', getFeltEfforts(athleteId, addDays(start, -FELT_DAYS))),
    timer.time('liftDays', loadLiftDays(athleteId)),
    timer.time(
      'nights',
      request.isLived ? readShortOfSleep(athleteId, start) : Promise.resolve(false),
    ),
    timer.time(
      'sky',
      request.isLived ? readRoughDays(athleteId, start, days) : Promise.resolve([]),
    ),
    timer.time('clock', readClock(athleteId, now)),
  ]);
  // Minutes and pace, which a phone records as well as a watch (ADR-217); a sport nothing
  // recorded is read from what the athlete said (ADR-218).
  const recorded = recordedHistories(
    logged.map((entry) => ({
      type: entry.type,
      date: format(entry.date, 'yyyy-MM-dd'),
      minutes: (entry.duration ?? 0) / 60,
      paceSecPerKm: entry.runMetrics?.paceSecPerKm ?? null,
    })),
    dayKey(start),
  );
  const histories = sportHistories(
    recorded,
    normalizeTrainingBackground(profile?.trainingBackground ?? null),
  );

  // Read only for the athletes who asked for speed work (ADR-234).
  const { sprints } = normalizeTrainingAvailability(profile?.trainingAvailability ?? null);
  const speed = sprints
    ? {
        choice: sprints,
        done: await getSpeedWorkDone(athleteId, addDays(start, -HISTORY_DAYS), start),
      }
    : null;

  const { races, primaryRace } = buildGoalsContext(goals, start);
  const goal = seasonGoal(goals, start, request.goalId ?? null);
  return {
    context,
    snapshot,
    profile,
    timer,
    facts: readFacts({
      context,
      snapshot,
      start,
      days,
      goal: primaryRace ? { title: primaryRace.title, date: dayKey(primaryRace.date) } : null,
      targetLoad: request.targetLoad,
    }),
    input: {
      start,
      days,
      gate: context,
      targetLoad: request.targetLoad,
      phase: planPhaseOf(request.phase),
      races: races.map((race) => dayKey(race.date)),
      // B and C races are steps toward the goal: a short taper, or the week's hard session.
      stepRaces: races.flatMap((race) =>
        race.priority === 'B' || race.priority === 'C'
          ? [{ date: dayKey(race.date), priority: race.priority }]
          : [],
      ),
      history: history.map((session) => ({
        date: format(session.date, 'yyyy-MM-dd'),
        type: session.type,
        intensity: session.intensity,
        completed: session.completed,
      })),
      locale: currentLocale(),
      conditions: {
        usual: usualStarts(logged),
        clock,
        shortOfSleep,
        rough,
      },
      profile: engineProfile(profile, goal, figureSportOf(goals), request.focus ?? null, {
        histories,
        feltEfforts: felt,
        liftDays,
        speed,
      }),
    },
  };
}
