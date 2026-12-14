import 'server-only';

import { ActivityType } from '@prisma/client';
import { addDays, format } from 'date-fns';
import { z } from 'zod';
import { isMultisportLegArray } from '@sharpit/app/lib/activity/multisport';
import { slicePmcWindow } from '@sharpit/app/lib/training/pmc/pmc';
import { getLatestAthleteSnapshot } from '@sharpit/server/infrastructure/athlete-state/snapshot-repository';
import { isStravaOnly } from '@sharpit/server/lib/activity/list/activity-dedup';
import { projectV1HealthOverview } from '@sharpit/server/lib/health/health-v1';
import { loadHealthOverviewInputs } from '@sharpit/server/lib/health/health-v1-data';
import { todayTrainingDayIdForAthlete } from '@sharpit/server/lib/journal/wellness-checkin';
import {
  athleteThresholds,
  buildPlannedSessionSteps,
} from '@sharpit/server/lib/planned-session/session-steps';
import { loadV1DayScores } from '@sharpit/server/lib/presentation/v1/day-scores';
import { projectV1TrainingLoad } from '@sharpit/server/lib/presentation/v1/training-load';
import {
  getActivitiesList,
  getActivityById,
  getAthleteProfile,
  getGoals,
  getHealthEntries,
  getPlannedSessions,
  getTrainingZoneNotes,
} from '@sharpit/server/lib/queries';
import {
  loadAthletePmcPoints,
  loadDailyTrainingStressEntries,
} from '@sharpit/server/lib/training/pmc/pmc-server';

/**
 * The read-only tools of the athlete's MCP connector (ADR-167). Each one reads the signed-in
 * athlete's own data through the readers the app already uses, and returns compact JSON with
 * units in the field names. None writes, none calls a model, none reads a blood test (ADR-128),
 * and Strava-only activities stay out (ADR-126): the answer goes to an AI assistant.
 */
export type AthleteDataTool = {
  name: string;
  description: string;
  inputSchema: z.ZodObject;
  run: (athleteId: string, input: unknown) => Promise<unknown>;
};

function defineTool<Schema extends z.ZodObject>(tool: {
  name: string;
  description: string;
  inputSchema: Schema;
  run: (athleteId: string, input: z.infer<Schema>) => Promise<unknown>;
}): AthleteDataTool {
  // Parsed again here so a caller that skips the SDK's validation still meets the bounds.
  return {
    ...tool,
    run: async (athleteId, input) => tool.run(athleteId, tool.inputSchema.parse(input)),
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = z.string().regex(DAY, 'Expected YYYY-MM-DD');
const MAX_ACTIVITIES = 50;
const MAX_PLAN_DAYS = 42;
const MAX_LOAD_DAYS = 180;

const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');
const noonOf = (dayId: string) => new Date(`${dayId}T12:00:00`);
const startOf = (dayId: string) => new Date(`${dayId}T00:00:00`);
const round = (value: number | null | undefined, digits = 0) =>
  value === null || value === undefined ? null : Number(value.toFixed(digits));

function daysBetween(from: string, to: string): number {
  return Math.round((startOf(to).getTime() - startOf(from).getTime()) / 86_400_000) + 1;
}

/** `to` defaults to the athlete's today, `from` to `defaultDays` before it. */
async function resolveRange(
  athleteId: string,
  input: { from?: string; to?: string },
  defaultDays: number,
): Promise<{ from: string; to: string }> {
  const to = input.to ?? (await todayTrainingDayIdForAthlete(athleteId));
  const from = input.from ?? dayKey(addDays(startOf(to), -(defaultDays - 1)));
  return { from, to };
}

type ListedActivity = Awaited<ReturnType<typeof getActivitiesList>>[number];

function activitySummary(activity: ListedActivity) {
  const distanceM =
    activity.runMetrics?.distanceM ??
    activity.bikeMetrics?.distanceM ??
    activity.swimMetrics?.distanceM ??
    activity.hikeMetrics?.distanceM ??
    null;
  return {
    id: activity.id,
    startedAt: activity.date.toISOString(),
    sport: activity.type,
    name: activity.title,
    durationMin: round(activity.duration === null ? null : activity.duration / 60, 1),
    distanceKm: round(distanceM === null ? null : distanceM / 1000, 2),
    load: round(activity.load, 1),
    tss: round(activity.bikeMetrics?.tss, 1),
    avgPowerW: round(activity.bikeMetrics?.avgPower),
    avgSwimPaceSecPer100m: round(activity.swimMetrics?.avgPaceSecPer100m),
    rpe: activity.rpe,
  };
}

const getAthleteProfileTool = defineTool({
  name: 'get_athlete_profile',
  description:
    "The athlete's sport profile: practiced sports, thresholds (FTP, lactate threshold HR, max HR, run threshold pace, swim CSS), VO2max, heart-rate zone method, and goals with their race dates.",
  inputSchema: z.object({}),
  run: async (athleteId) => {
    const [profile, goals] = await Promise.all([getAthleteProfile(athleteId), getGoals(athleteId)]);
    return {
      sex: profile?.sex ?? null,
      birthYear: profile?.birthDate?.getUTCFullYear() ?? null,
      heightCm: profile?.heightCm ?? null,
      practicedSports: profile?.practicedSports ?? null,
      thresholds: {
        ftpW: profile?.ftpW ?? null,
        lthrBpm: profile?.lthr ?? null,
        maxHrBpm: profile?.maxHr ?? null,
        runThresholdPaceSecPerKm: round(profile?.runThresholdPaceSecPerKm),
        runEasyPaceSecPerKm: round(profile?.runEasyPaceSecPerKm),
        swimCssSecPer100m: round(profile?.swimCssSecPer100m),
        vo2maxRunning: profile?.vo2maxRunning ?? null,
        vo2maxCycling: profile?.vo2maxCycling ?? null,
        syncedAt: profile?.thresholdsSyncedAt?.toISOString() ?? null,
      },
      hrZoneMethod: profile?.hrZoneMethod ?? 'LTHR',
      goals: goals.slice(0, 20).map((goal) => ({
        title: goal.title,
        kind: goal.kind,
        priority: goal.priority,
        raceFormat: goal.raceFormat,
        targetPerformance: goal.targetPerformance,
        targetDate: goal.targetDate ? dayKey(goal.targetDate) : null,
        location: goal.location,
        achieved: goal.achieved,
      })),
    };
  },
});

const listActivitiesTool = defineTool({
  name: 'list_activities',
  description:
    'Completed workouts between two dates (inclusive, YYYY-MM-DD; default the last 14 days), newest first: sport, name, duration, distance, training load/TSS, average power or swim pace. Use get_activity for one workout in detail.',
  inputSchema: z
    .object({
      from: day.optional().describe('First day, YYYY-MM-DD.'),
      to: day.optional().describe("Last day, YYYY-MM-DD (default: the athlete's today)."),
      sport: z.enum(ActivityType).optional(),
      limit: z.number().int().min(1).max(MAX_ACTIVITIES).optional().describe('Default 20, max 50.'),
    })
    // An inverted range answered an empty list, which an assistant reads as « no workouts ».
    .refine(({ from, to }) => !from || !to || from <= to, 'from must be on or before to'),
  run: async (athleteId, input) => {
    const { from, to } = await resolveRange(athleteId, input, 14);
    const activities = await getActivitiesList(athleteId, {
      type: input.sport,
      after: startOf(from),
      before: addDays(startOf(to), 1),
      limit: input.limit ?? 20,
      forAi: true,
    });
    return { from, to, activities: activities.map(activitySummary) };
  },
});

const getActivityTool = defineTool({
  name: 'get_activity',
  description:
    'One completed workout by id (from list_activities): summary, heart rate, power, pace, cadence, elevation, RPE, notes, strength sets and multisport legs. No raw streams.',
  inputSchema: z.object({ id: z.string().min(1).max(64) }),
  run: async (athleteId, { id }) => {
    const activity = await getActivityById(athleteId, id);
    if (!activity || activity.mergedIntoId || isStravaOnly(activity.source)) {
      return { found: false };
    }
    const legs = isMultisportLegArray(activity.multisportLegs) ? activity.multisportLegs : [];
    return {
      found: true,
      ...activitySummary(activity),
      feeling: activity.feeling,
      notes: activity.notes,
      run: activity.runMetrics && {
        paceSecPerKm: round(activity.runMetrics.paceSecPerKm),
        avgHrBpm: activity.runMetrics.avgHr,
        avgPowerW: round(activity.runMetrics.avgPower),
        cadenceSpm: activity.runMetrics.cadence,
        elevationM: round(activity.runMetrics.elevationM),
      },
      bike: activity.bikeMetrics && {
        avgPowerW: round(activity.bikeMetrics.avgPower),
        normalizedPowerW: round(activity.bikeMetrics.normalizedPower),
        intensityFactor: round(activity.bikeMetrics.intensityFactor, 2),
        tss: round(activity.bikeMetrics.tss, 1),
        avgCadenceRpm: activity.bikeMetrics.avgCadence,
        elevationM: round(activity.bikeMetrics.elevationM),
      },
      swim: activity.swimMetrics && {
        avgPaceSecPer100m: round(activity.swimMetrics.avgPaceSecPer100m),
        swolf: round(activity.swimMetrics.swolf),
        sets: activity.swimMetrics.sets,
      },
      strengthSets: activity.strengthSets.slice(0, 40).map((set) => ({
        exercise: set.exercise,
        sets: set.sets,
        reps: set.reps,
        weightKg: set.weightKg,
      })),
      legs: legs.map((leg) => ({
        kind: leg.kind,
        label: leg.label,
        durationMin: round(leg.durationSec / 60, 1),
        distanceKm: round(leg.distanceM === null ? null : leg.distanceM / 1000, 2),
        avgHrBpm: leg.avgHr,
      })),
      plannedSessionId: activity.plannedSession?.id ?? null,
      goal: activity.goal && { title: activity.goal.title, raceFormat: activity.goal.raceFormat },
    };
  },
});

const getTrainingPlanTool = defineTool({
  name: 'get_training_plan',
  description:
    "Planned sessions between two dates (inclusive, YYYY-MM-DD, at most 42 days; default the next 14 days from the athlete's today), with duration, planned load, intensity, completion and the step targets resolved against the athlete's thresholds. A warm-up, recovery or cool-down has no target but a guide: a ceiling not to exceed and an RPE to feel, never a band to hold.",
  inputSchema: z
    .object({ from: day.optional(), to: day.optional() })
    .refine(
      ({ from, to }) => !from || !to || (from <= to && daysBetween(from, to) <= MAX_PLAN_DAYS),
      `from must be on or before to, at most ${MAX_PLAN_DAYS} days apart`,
    ),
  run: async (athleteId, input) => {
    const from = input.from ?? (await todayTrainingDayIdForAthlete(athleteId));
    const to = input.to ?? dayKey(addDays(startOf(from), 13));
    const last = daysBetween(from, to) > MAX_PLAN_DAYS ? dayKey(addDays(startOf(from), 41)) : to;
    const [sessions, profile, zones] = await Promise.all([
      getPlannedSessions(athleteId, { from: startOf(from), to: startOf(last) }),
      getAthleteProfile(athleteId),
      getTrainingZoneNotes(athleteId),
    ]);
    const thresholds = athleteThresholds(profile);
    return {
      from,
      to: last,
      sessions: sessions.map((session) => ({
        date: dayKey(session.date),
        startTime: session.startTime,
        sport: session.type,
        title: session.title,
        description: session.description,
        durationMin: session.durationMin,
        plannedLoad: round(session.load, 1),
        intensity: session.intensity,
        isKey: session.isKey,
        completed: session.completed,
        steps: buildPlannedSessionSteps(session, thresholds, {
          defaultPoolLengthM: profile?.defaultPoolLengthM,
          zones,
        }).steps.map(({ label, detail, target, guideCeiling, guideFeel, repeat, notes }) => ({
          label,
          detail,
          target,
          // ADR-191: a guide, not a target — the score never punishes going easier than it.
          guide: guideFeel ? { ceiling: guideCeiling ?? null, feel: guideFeel } : null,
          repeat,
          notes,
        })),
      })),
    };
  },
});

const getDayReadinessTool = defineTool({
  name: 'get_day_readiness',
  description:
    "One day's readiness (default: the athlete's today): sleep, HRV against its baseline, resting heart rate, the watch's readiness, stress, steps, and SharpIt's own reading of the day (readiness, verdict, limiting factor, strain and target strain band) when it was computed.",
  inputSchema: z.object({ date: day.optional().describe('YYYY-MM-DD.') }),
  run: async (athleteId, input) => {
    const date = input.date ?? (await todayTrainingDayIdForAthlete(athleteId));
    // The persisted snapshot only: building one here would write and could run the briefing.
    const [entries, snapshot] = await Promise.all([
      getHealthEntries(athleteId, 1, noonOf(date)),
      getLatestAthleteSnapshot({ athleteId, trainingDayId: date }),
    ]);
    const health = entries.find((entry) => dayKey(entry.date) === date) ?? null;
    const scores = snapshot
      ? await loadV1DayScores(athleteId, date, new Date(), { snapshot })
      : null;
    return {
      date,
      sleep: health && {
        durationMin: health.sleepMinutes,
        score0to100: health.sleepScore,
        deepMin: health.sleepDeepMin,
        remMin: health.sleepRemMin,
        lightMin: health.sleepLightMin,
        awakeMin: health.sleepAwakeMin,
        napMin: health.napMinutes,
        respirationBrpm: round(health.sleepRespiration, 1),
      },
      hrvMs: health?.hrv ?? null,
      hrvBaselineMs: health && { low: health.hrvBaselineLow, high: health.hrvBaselineHigh },
      hrvStatus: health?.hrvStatus ?? null,
      restingHrBpm: health?.restingHr ?? null,
      watchReadiness0to100: health?.recoveryScore ?? null,
      watchReadinessLevel: health?.readinessLevel ?? null,
      bodyBattery0to100: health?.bodyBattery ?? null,
      stressAvg0to100: health?.stress ?? null,
      steps: health?.totalSteps ?? null,
      sharpit: snapshot && {
        readiness0to100: snapshot.readiness,
        verdict: snapshot.todaysDecision,
        limitingFactor: snapshot.limitingFactor,
        confidence0to1: snapshot.confidence,
        strain0to21: snapshot.dailyStrain?.strainScore ?? null,
        targetStrainBand: scores?.targetBand && {
          low: scores.targetBand.low,
          high: scores.targetBand.high,
          status: scores.targetBand.status,
        },
        energyBank0to100: scores?.energyBank?.value ?? null,
      },
    };
  },
});

const getTrainingLoadTool = defineTool({
  name: 'get_training_load',
  description:
    'Training load over the last N days (default 42, max 180) up to today: fitness (CTL), fatigue (ATL) and form (TSB) per day. Per-workout load is in list_activities.',
  inputSchema: z.object({ days: z.number().int().min(1).max(MAX_LOAD_DAYS).optional() }),
  run: async (athleteId, input) => {
    const today = await todayTrainingDayIdForAthlete(athleteId);
    const refDate = new Date(`${today}T12:00:00.000Z`);
    const [points, dailyStress] = await Promise.all([
      loadAthletePmcPoints(athleteId, { refDate }),
      loadDailyTrainingStressEntries(athleteId, { refDate }),
    ]);
    const load = projectV1TrainingLoad(today, points, dailyStress);
    // CTL/ATL/TSB only, as the coach reads them: a daily or weekly TSS is a direct sum that
    // would carry Strava-only sessions' figures to the assistant (ADR-126, amended 2026-11-29).
    return {
      referenceDay: today,
      days: slicePmcWindow(points, input.days ?? 42, refDate).map(({ date, ctl, atl, tsb }) => ({
        date,
        ctl: round(ctl, 1),
        atl: round(atl, 1),
        tsb: round(tsb, 1),
      })),
      calibration: load.calibration,
    };
  },
});

const getHealthOverviewTool = defineTool({
  name: 'get_health_overview',
  description:
    "The athlete's health overview: vital signs (resting HR, HRV, respiration), body composition and daily markers, each against a published norm and the athlete's own month, what deserves attention, and the biological age when the athlete has SharpIt Pro. Blood test results are never included.",
  inputSchema: z.object({}),
  run: async (athleteId) => {
    const overview = projectV1HealthOverview(
      await loadHealthOverviewInputs(athleteId, new Date(), { blood: false }),
    );
    const age = overview.synthesis.biologicalAge;
    if (!age) {
      return overview;
    }
    // Blood is never read here, so « missing » would be false: the assistant would ask for a
    // test the athlete already has.
    return {
      ...overview,
      synthesis: {
        ...overview.synthesis,
        biologicalAge: { ...age, missingBloodMarkers: undefined },
      },
    };
  },
});

export const ATHLETE_DATA_TOOLS: readonly AthleteDataTool[] = [
  getAthleteProfileTool,
  listActivitiesTool,
  getActivityTool,
  getTrainingPlanTool,
  getDayReadinessTool,
  getTrainingLoadTool,
  getHealthOverviewTool,
];
