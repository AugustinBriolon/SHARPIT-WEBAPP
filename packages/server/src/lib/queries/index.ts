import { cache } from 'react';
import { isSet } from '@sharpit/shared/value';
import { dedupeBodyCompositionByDay } from '@sharpit/app/lib/health/body-composition';
import { isMultisportLegArray, type MultisportLeg } from '@sharpit/app/lib/activity/multisport';
import {
  activityInclude,
  activityDetailInclude,
  activityListSelect,
  activityCoachSelect,
  activityPmcSelect,
  visibleActivityWhere,
  aiReadableActivityWhere,
} from '@sharpit/app/lib/query/activity-include';
import { physicalNoteInclude, planWeekInclude } from '@sharpit/app/lib/query/activity-include';
import { linkPlannedSessionActivity } from '@sharpit/server/lib/queries/planned-sessions';
import {
  ActivityType,
  type AthleteSex,
  FunctionalImpact,
  type HrZoneMethod,
  type ObservationContext,
  type PainCourse,
  type PainMoment,
  type PhysicalStatus,
  Prisma,
} from '@prisma/client';
import {
  impactAfterReading,
  resolvedRecently,
} from '@sharpit/app/lib/physical-health/zone-follow-up';
import { MAX_RELAPSE_WATCH_DAYS } from '@sharpit/app/lib/physical-health/zone-thresholds';
import { addDays, endOfDay, format, startOfDay } from 'date-fns';
import { speedWorkOf } from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import { prisma } from '@sharpit/db/client';
import { dedupeNutritionRowsByDay } from '@sharpit/app/lib/nutrition/food-log/nutrition-source';
import type { DisplayMode } from '@sharpit/app/lib/preferences/display-mode';

export {
  createBrickSessions,
  createPlannedSession,
  deletePlannedSession,
  getBrickEvaluation,
  getBrickSessions,
  getPlannedSessionById,
  getPlannedSessions,
  getPlannedSessionsForCoach,
  linkPlannedSessionActivity,
  rescheduleBrickSessions,
  setBrickEvaluation,
  setPlannedSessionAnalysis,
  updatePlannedSession,
} from '@sharpit/server/lib/queries/planned-sessions';

export async function getActivities(
  athleteId: string,
  params?: { type?: ActivityType; limit?: number; forAi?: boolean },
) {
  return prisma.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      ...(params?.forAi ? aiReadableActivityWhere : {}),
      ...(params?.type ? { type: params.type } : {}),
    },
    include: activityInclude,
    orderBy: { date: 'desc' },
    take: params?.limit,
  });
}

export async function getActivitiesList(
  athleteId: string,
  params?: {
    type?: ActivityType;
    limit?: number;
    sinceDays?: number;
    /** Page cursor: only activities started strictly before this instant. */
    before?: Date;
    /** Lower bound: only activities started at or after this instant. */
    after?: Date;
    /** Read for an AI model: Strava-only activities left out (ADR-126). */
    forAi?: boolean;
  },
) {
  const where: Prisma.ActivityWhereInput = {
    athleteId,
    ...visibleActivityWhere,
    ...(params?.forAi ? aiReadableActivityWhere : {}),
  };
  if (params?.type) {
    where.type = params.type;
  }
  where.date = activityDateWindow(params?.sinceDays, params?.before, params?.after);
  return prisma.activity.findMany({
    where,
    select: activityListSelect,
    // shortcut: the cursor is a start time, so two sessions starting the same second across a page edge would lose one; use a (date, id) cursor if that ever shows.
    orderBy: [{ date: 'desc' }, { id: 'desc' }],
    take: params?.limit,
  });
}

/** The list's date bounds: a look-back window, a lower bound and a page cursor, in any mix. */
export function activityDateWindow(
  sinceDays?: number,
  before?: Date,
  after?: Date,
): Prisma.DateTimeFilter | undefined {
  const window: Prisma.DateTimeFilter = {};
  const lowerBounds = [
    sinceDays ? startOfDay(addDays(new Date(), -sinceDays)) : null,
    after && !Number.isNaN(after.getTime()) ? after : null,
  ].filter((date): date is Date => date !== null);
  if (lowerBounds.length) {
    // Both given (a demo's clamp and a requested window): the later one holds.
    window.gte = new Date(Math.max(...lowerBounds.map((date) => date.getTime())));
  }
  if (before && !Number.isNaN(before.getTime())) {
    window.lt = before;
  }
  return Object.keys(window).length ? window : undefined;
}

/** Slim activities for Coach context assembly (prompt + PMC). */
export async function getActivitiesForCoach(
  athleteId: string,
  params?: { limit?: number; sinceDays?: number },
) {
  const where: Prisma.ActivityWhereInput = {
    athleteId,
    ...visibleActivityWhere,
    ...aiReadableActivityWhere,
  };
  if (params?.sinceDays) {
    where.date = { gte: startOfDay(addDays(new Date(), -params.sinceDays)) };
  }
  return prisma.activity.findMany({
    where,
    select: activityCoachSelect,
    orderBy: { date: 'desc' },
    take: params?.limit,
  });
}

/** Recorded on the watch, no training: counted, a breathing exercise added load to its day. */
const AT_REST = ['breathwork', 'meditation'];

/**
 * Every activity ever recorded, narrowest possible shape, for the PMC.
 *
 * No `sinceDays`, no `limit`, on purpose: the CTL/ATL recurrence converges over
 * ~3x its 42-day time constant, so truncating the input silently understates
 * chronic load. See ADR-011.
 */
export async function getActivitiesForPmc(athleteId: string, since?: Date) {
  return prisma.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      ...(since ? { date: { gte: since } } : {}),
      // SQL drops a null from « not in »: a session without a named sport is kept by name.
      OR: [{ sport: null }, { sport: { notIn: AT_REST } }],
    },
    select: activityPmcSelect,
    orderBy: { date: 'asc' },
  });
}

/** Hard sessions done and rated since a day, for the engine to compare with what they asked (ADR-229). */
export async function getFeltEfforts(athleteId: string, since: Date) {
  const rows = await prisma.activity.findMany({
    where: {
      athleteId,
      rpe: { not: null },
      date: { gte: since },
      plannedSession: { is: { intensity: { in: ['TEMPO', 'THRESHOLD', 'VO2MAX'] } } },
    },
    select: {
      type: true,
      rpe: true,
      plannedSession: { select: { intensity: true, endurancePrescription: true } },
    },
  });
  return rows.map(({ type, rpe, plannedSession }) => ({
    type,
    rpe: rpe!,
    // A sprint session feels light by design: it says nothing of the athlete's hard work (ADR-234).
    intensity:
      speedWorkOf(plannedSession?.endurancePrescription) === 'SPRINT'
        ? null
        : (plannedSession?.intensity ?? null),
  }));
}

/** Runs done that held strides or sprints, oldest first (ADR-234). */
export async function getSpeedWorkDone(athleteId: string, from: Date, to: Date) {
  const rows = await prisma.plannedSession.findMany({
    where: { athleteId, type: 'RUN', completed: true, date: { gte: from, lt: to } },
    select: { date: true, endurancePrescription: true },
    orderBy: { date: 'asc' },
  });
  return rows.flatMap(({ date, endurancePrescription }) => {
    const kind = speedWorkOf(endurancePrescription);
    return kind ? [{ date: format(date, 'yyyy-MM-dd'), kind }] : [];
  });
}

/** The athlete's runs, rides and swims between two dates, as the week engine reads them (ADR-217). */
export async function getEnduranceLogForEngine(athleteId: string, from: Date, to: Date) {
  return prisma.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      type: { in: ['RUN', 'BIKE', 'SWIM'] },
      date: { gte: from, lt: to },
    },
    select: {
      type: true,
      date: true,
      duration: true,
      runMetrics: { select: { paceSecPerKm: true } },
    },
    orderBy: { date: 'asc' },
  });
}

/**
 * Minimal activity rows for AthleteSnapshot phase context.
 * Avoids metrics / strength sets / plannedSession joins used by detail views.
 */
export async function getActivitiesForSnapshotPhase(athleteId: string, limit = 40) {
  return prisma.activity.findMany({
    where: { athleteId, ...visibleActivityWhere },
    select: {
      id: true,
      date: true,
      type: true,
      load: true,
      duration: true,
      title: true,
    },
    orderBy: { date: 'desc' },
    take: limit,
  });
}

/** Per-request dedupe — detail page + nested helpers share one DB round-trip. */
export const getActivityById = cache(async (athleteId: string, id: string) => {
  return prisma.activity.findFirst({
    where: { id, athleteId },
    include: activityDetailInclude,
  });
});

/** One activity in the Coach prompt shape (same select as `getActivitiesForCoach`). */
export async function getActivityForCoach(athleteId: string, id: string) {
  return prisma.activity.findFirst({
    where: { id, athleteId, ...aiReadableActivityWhere },
    select: activityCoachSelect,
  });
}

/** Multisport legs — persisted or fetched from Garmin when missing.
 *
 * Persist is intentionally non-blocking: this helper is called from RSC pages
 * where `after()` is not always available. Prefer `after()` when in a request
 * context; otherwise fire-and-forget so the legs return immediately.
 */
export async function getMultisportLegsForActivity(
  _athleteId: string,
  activity: {
    id: string;
    type: ActivityType;
    garminId: string | null;
    multisportLegs: unknown;
  },
): Promise<MultisportLeg[] | null> {
  if (activity.type !== ActivityType.TRIATHLON) {
    return null;
  }
  if (isMultisportLegArray(activity.multisportLegs)) {
    return activity.multisportLegs;
  }
  return null;
}

export async function createActivity(athleteId: string, data: Prisma.ActivityUncheckedCreateInput) {
  return prisma.activity.create({
    data: { ...data, athleteId },
    include: activityDetailInclude,
  });
}

/** How long after a creation the same request is read as its retry (ADR-177). */
export const ACTIVITY_RETRY_WINDOW_MS = 15 * 60 * 1000;

/**
 * The activity a retried creation already made: same athlete, sport, start and duration, logged
 * by hand within the retry window. A client whose answer was lost sends the request again; it
 * must get the row it created, not a second one.
 */
export async function findJustCreatedActivity(
  athleteId: string,
  twin: { type: Prisma.ActivityUncheckedCreateInput['type']; date: Date; duration: number | null },
  now = new Date(),
) {
  return prisma.activity.findFirst({
    where: {
      athleteId,
      type: twin.type,
      date: twin.date,
      duration: twin.duration,
      source: 'manual',
      createdAt: { gte: new Date(now.getTime() - ACTIVITY_RETRY_WINDOW_MS) },
    },
    orderBy: { createdAt: 'asc' },
    include: activityDetailInclude,
  });
}

export async function updateActivity(
  athleteId: string,
  id: string,
  data: Prisma.ActivityUpdateInput,
) {
  // updateMany rejects nested relation writes (runMetrics / swimMetrics / …).
  // Scope by athleteId first (IDOR), then update by primary key so upserts work.
  const owned = await prisma.activity.findFirst({
    where: { id, athleteId },
    select: { id: true },
  });
  if (!owned) {
    return null;
  }
  return prisma.activity.update({
    where: { id },
    data,
    include: activityDetailInclude,
  });
}

/**
 * Deletes an activity and, for a multisport parent, the legs it absorbed — else `onDelete:
 * SetNull` would surface them again as duplicates. Same semantics as any deletion: a provider
 * may re-import them on its next sync, and unification then rebuilds the race.
 */
export async function deleteActivity(athleteId: string, id: string) {
  const owned = await prisma.activity.findFirst({ where: { id, athleteId }, select: { id: true } });
  if (!owned) {
    return null;
  }
  const legs = await prisma.activity.findMany({
    where: { athleteId, mergedIntoId: id },
    select: { id: true, garminId: true, stravaId: true, date: true },
  });
  const mergedLegIds = legs.map((leg) => leg.id);

  // Prisma onDelete:SetNull only clears activityId — completed/analysis stay.
  // Reuse the full unlink path so the planned session returns to "planned".
  const linked = await prisma.plannedSession.findMany({
    where: { activityId: { in: [id, ...mergedLegIds] }, athleteId },
    select: { id: true },
  });
  for (const session of linked) {
    await linkPlannedSessionActivity(athleteId, session.id, null);
  }
  if (mergedLegIds.length > 0) {
    await prisma.activity.deleteMany({ where: { athleteId, id: { in: mergedLegIds } } });
  }
  const deleted = await prisma.activity.delete({ where: { id } });
  return { ...deleted, mergedLegIds, mergedLegs: legs };
}

export async function getDashboardData(athleteId: string) {
  const today = startOfDay(new Date());
  const weekAgo = addDays(today, -42);

  const [todayActivities, recentActivities, todayHealth, primaryGoal] = await Promise.all([
    prisma.activity.findMany({
      where: { athleteId, ...visibleActivityWhere, date: { gte: today, lt: addDays(today, 1) } },
      include: activityInclude,
      orderBy: { date: 'asc' },
    }),
    prisma.activity.findMany({
      where: { athleteId, ...visibleActivityWhere, date: { gte: weekAgo } },
      select: { load: true, date: true },
      orderBy: { date: 'desc' },
    }),
    prisma.dailyHealth.findUnique({
      where: { athleteId_date: { athleteId, date: today } },
    }),
    prisma.goal.findFirst({
      where: {
        athleteId,
        kind: 'RACE',
        achieved: false,
        targetDate: { gte: today },
      },
      orderBy: { targetDate: 'asc' },
    }),
  ]);

  return {
    todayActivities,
    recentActivities,
    todayHealth,
    primaryGoal,
  };
}

export async function getAnalyticsActivities(athleteId: string) {
  return prisma.activity.findMany({
    where: { athleteId, ...visibleActivityWhere },
    select: {
      date: true,
      type: true,
      duration: true,
      load: true,
      bikeMetrics: { select: { tss: true } },
    },
    orderBy: { date: 'asc' },
  });
}

export async function getGoals(athleteId: string) {
  return prisma.goal.findMany({
    where: { athleteId },
    orderBy: [{ achieved: 'asc' }, { targetDate: 'asc' }, { createdAt: 'desc' }],
  });
}

export async function getGoalById(athleteId: string, id: string) {
  return prisma.goal.findFirst({ where: { id, athleteId } });
}

/** A goal id a client sends is the athlete's own, or none at all: never another athlete's. */
export async function isOwnGoalOrNone(athleteId: string, goalId: string | null | undefined) {
  return !goalId || (await getGoalById(athleteId, goalId)) !== null;
}

/** Visible activities done for a goal, latest first (race results). */
export async function getGoalActivities(athleteId: string, goalId: string) {
  return prisma.activity.findMany({
    where: { athleteId, goalId, ...visibleActivityWhere },
    select: { id: true, title: true, type: true, date: true, duration: true },
    orderBy: { date: 'desc' },
  });
}

export async function createGoal(athleteId: string, data: Prisma.GoalUncheckedCreateInput) {
  return prisma.goal.create({ data: { ...data, athleteId } });
}

export async function updateGoal(athleteId: string, id: string, data: Prisma.GoalUpdateInput) {
  const { count } = await prisma.goal.updateMany({ where: { id, athleteId }, data });
  if (count === 0) {
    return null;
  }
  return prisma.goal.findUnique({ where: { id } });
}

export async function deleteGoal(athleteId: string, id: string) {
  const owned = await prisma.goal.findFirst({ where: { id, athleteId }, select: { id: true } });
  if (!owned) {
    return null;
  }
  return prisma.goal.delete({ where: { id } });
}

export async function getNextRace(athleteId: string) {
  return prisma.goal.findFirst({
    where: {
      athleteId,
      kind: 'RACE',
      achieved: false,
      targetDate: { gte: startOfDay(new Date()) },
    },
    orderBy: { targetDate: 'asc' },
  });
}

export async function getHealthEntries(athleteId: string, days = 90, refDate: Date = new Date()) {
  const { loadResolvedSourcePrefs } =
    await import('@sharpit/server/lib/integrations/source-prefs-store');
  const prefs = await loadResolvedSourcePrefs(athleteId);
  // Any source enabled for the class feeds the day rows — Garmin, or Apple Health alone.
  if ((prefs.classes.wearable_health?.enabled.length ?? 0) === 0) {
    return [];
  }
  const end = endOfDay(refDate);
  const since = startOfDay(addDays(refDate, -(days - 1)));
  return prisma.dailyHealth.findMany({
    where: { athleteId, date: { gte: since, lte: end } },
    orderBy: { date: 'desc' },
  });
}

/** Start instants only — callers map them to training days. */
export async function getActivityDatesInRange(athleteId: string, from: Date, to: Date) {
  const rows = await prisma.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      date: { gte: startOfDay(from), lte: endOfDay(to) },
    },
    select: { date: true },
  });
  return rows.map((row) => row.date);
}

/** `from` / `to` are `YYYY-MM-DD` — nutrition days are stored at UTC midnight. */
export async function getNutritionCaloriesInRange(athleteId: string, from: string, to: string) {
  const rows = await prisma.dailyNutrition.findMany({
    where: {
      athleteId,
      date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) },
    },
    select: { date: true, calories: true, provider: true },
  });
  return dedupeNutritionRowsByDay(rows).map(({ date, calories }) => ({ date, calories }));
}

export async function getBodyCompositionMeasurements(athleteId: string, days?: number) {
  const { loadResolvedSourcePrefs } =
    await import('@sharpit/server/lib/integrations/source-prefs-store');
  const prefs = await loadResolvedSourcePrefs(athleteId);
  const since = isSet(days) ? startOfDay(addDays(new Date(), -days)) : null;
  const rows = await prisma.bodyCompositionMeasurement.findMany({
    where: since ? { athleteId, measuredAt: { gte: since } } : { athleteId },
    orderBy: { measuredAt: 'desc' },
  });
  return dedupeBodyCompositionByDay(rows, prefs.classes.body);
}

export async function getPhysicalNotes(athleteId: string) {
  return prisma.physicalNote.findMany({
    where: { athleteId },
    include: physicalNoteInclude,
    orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
  });
}

export async function getPhysicalNoteById(athleteId: string, id: string) {
  return prisma.physicalNote.findFirst({
    where: { id, athleteId },
    include: physicalNoteInclude,
  });
}

export async function getActivePhysicalNotes(athleteId: string) {
  return prisma.physicalNote.findMany({
    where: { athleteId, status: { not: 'RESOLVED' }, affectsTraining: true },
    include: physicalNoteInclude,
    orderBy: { severity: 'desc' },
  });
}

/**
 * The zones generation reads (ADR-068): every open one, and the pains resolved recently
 * enough to still warrant care against a relapse.
 */
export async function getTrainingZoneNotes(athleteId: string, now = new Date()) {
  // The longest watch is read from the database, then each resolved zone keeps its own tissue's
  // (ADR-180): a back pain closed 50 days ago is out, a sprain closed 50 days ago is in.
  const relapseSince = new Date(now.getTime() - MAX_RELAPSE_WATCH_DAYS * 86_400_000);
  const notes = await prisma.physicalNote.findMany({
    where: {
      athleteId,
      affectsTraining: true,
      OR: [{ status: { not: 'RESOLVED' } }, { resolvedAt: { gte: relapseSince } }],
    },
    include: physicalNoteInclude,
    orderBy: { severity: 'desc' },
  });
  return notes.filter((note) => note.status !== 'RESOLVED' || resolvedRecently(note, now));
}

/** A status change is a point on the zone's timeline: resolved, under watch, reopened. */
export async function recordPhysicalStatusChange(noteId: string, status: PhysicalStatus) {
  return prisma.physicalCheckin.create({ data: { noteId, status } });
}

export async function createPhysicalNote(
  athleteId: string,
  data: Prisma.PhysicalNoteUncheckedCreateInput,
) {
  return prisma.physicalNote.create({ data: { ...data, athleteId }, include: physicalNoteInclude });
}

export async function updatePhysicalNote(
  athleteId: string,
  id: string,
  data: Prisma.PhysicalNoteUncheckedUpdateInput,
) {
  const { count } = await prisma.physicalNote.updateMany({ where: { id, athleteId }, data });
  if (count === 0) {
    return null;
  }
  return prisma.physicalNote.findUnique({ where: { id }, include: physicalNoteInclude });
}

export async function deletePhysicalNote(athleteId: string, id: string) {
  const owned = await prisma.physicalNote.findFirst({
    where: { id, athleteId },
    select: { id: true },
  });
  if (!owned) {
    return null;
  }
  // The engine's mirror goes with the zone (ADR-214): left behind, it kept shaping the plan.
  const mirror = { legacyPhysicalNoteId: id, athleteId };
  const [, , note] = await prisma.$transaction([
    prisma.conditionObservation.deleteMany({ where: { condition: mirror } }),
    prisma.condition.deleteMany({ where: mirror }),
    prisma.physicalNote.delete({ where: { id } }),
  ]);
  return note;
}

function severityToFunctionalImpact(severity: number | null | undefined) {
  if (severity === undefined || severity === null || severity === undefined) {
    return null;
  }
  if (severity === 0) {
    return 'NONE';
  }
  if (severity <= 3) {
    return 'MILD';
  }
  if (severity <= 6) {
    return 'MODERATE';
  }
  if (severity <= 8) {
    return 'LIMITING';
  }
  return 'STOPPED';
}

/** A reading as the check-in route takes it (ADR-214 adds when and which session). */
type CheckinData = {
  severity?: number | null;
  comment?: string | null;
  date?: Date;
  functionalImpact?: FunctionalImpact | null;
  moment?: PainMoment | null;
  course?: PainCourse | null;
  activityId?: string | null;
  plannedSessionId?: string | null;
};

/** The engine's word for when a reading was taken. */
const OBSERVATION_CONTEXT: Record<PainMoment, ObservationContext> = {
  WAKING: 'MORNING_CHECKIN',
  WARM_UP: 'DURING_SESSION',
  DURING: 'DURING_SESSION',
  AFTER: 'AFTER_SESSION',
  REST: 'MANUAL',
};

async function recordConditionObservationForCheckin(input: {
  athleteId: string;
  noteId: string;
  condition: NonNullable<Awaited<ReturnType<typeof prisma.condition.findFirst>>>;
  checkin: Awaited<ReturnType<typeof prisma.physicalCheckin.create>>;
  data: CheckinData;
}) {
  const { athleteId, condition, checkin, data } = input;
  const observedAt = data.date ?? new Date();
  const symptomPresent = isSet(data.severity) ? data.severity > 0 : true;

  await prisma.conditionObservation.create({
    data: {
      athleteId,
      conditionId: condition.id,
      observedAt,
      context: data.moment ? OBSERVATION_CONTEXT[data.moment] : 'MANUAL',
      source: 'ATHLETE',
      symptomPresent,
      activityId: data.activityId ?? null,
      plannedSessionId: data.plannedSessionId ?? null,
      severityReported: data.severity ?? null,
      functionalImpact: data.functionalImpact ?? severityToFunctionalImpact(data.severity),
      bodyRegion: condition.bodyRegion,
      side: condition.side,
      type: condition.type,
      comment: data.comment ?? null,
      legacyPhysicalCheckinId: checkin.id,
    },
  });

  await prisma.condition.update({
    where: { id: condition.id },
    data: {
      lastObservationAt: observedAt,
      observationCount: { increment: 1 },
    },
  });
}

/** The linked sessions kept only when they are the athlete's own: another id is dropped. */
async function ownedSessionLinks(
  athleteId: string,
  data: Pick<CheckinData, 'activityId' | 'plannedSessionId'>,
): Promise<Pick<CheckinData, 'activityId' | 'plannedSessionId'>> {
  const [activity, planned] = await Promise.all([
    data.activityId
      ? prisma.activity.findFirst({
          where: { id: data.activityId, athleteId },
          select: { id: true },
        })
      : null,
    data.plannedSessionId
      ? prisma.plannedSession.findFirst({
          where: { id: data.plannedSessionId, athleteId },
          select: { id: true },
        })
      : null,
  ]);
  return { activityId: activity?.id ?? null, plannedSessionId: planned?.id ?? null };
}

export async function addPhysicalCheckin(athleteId: string, noteId: string, input: CheckinData) {
  const note = await prisma.physicalNote.findFirst({
    where: { id: noteId, athleteId },
    select: { id: true, functionalImpact: true },
  });
  if (!note) {
    return null;
  }
  const data = { ...input, ...(await ownedSessionLinks(athleteId, input)) };

  const checkin = await prisma.physicalCheckin.create({
    data: {
      noteId,
      severity: data.severity ?? null,
      comment: data.comment ?? null,
      functionalImpact: data.functionalImpact ?? null,
      moment: data.moment ?? null,
      course: data.course,
      activityId: data.activityId ?? null,
      plannedSessionId: data.plannedSessionId ?? null,
      ...(data.date ? { date: data.date } : {}),
    },
  });

  // The latest reading is the zone's current state — what the training strategy reads.
  if (isSet(data.severity) || data.functionalImpact) {
    const impact =
      data.functionalImpact ??
      impactAfterReading(note.functionalImpact, data.severity, data.course);
    await prisma.physicalNote.update({
      where: { id: noteId },
      data: {
        ...(isSet(data.severity) ? { severity: data.severity } : {}),
        ...(impact ? { functionalImpact: impact } : {}),
      },
    });
  }

  const condition = await prisma.condition.findFirst({
    where: { legacyPhysicalNoteId: noteId, athleteId },
  });

  if (condition) {
    await recordConditionObservationForCheckin({
      athleteId,
      noteId,
      condition,
      checkin,
      data,
    });
  }

  return getPhysicalNoteById(athleteId, noteId);
}

export async function deletePhysicalCheckin(athleteId: string, id: string) {
  const owned = await prisma.physicalCheckin.findFirst({
    where: { id, note: { athleteId } },
    select: { id: true },
  });
  if (!owned) {
    return null;
  }
  return prisma.physicalCheckin.delete({ where: { id } });
}

/** Per-request dedupe across settings / coach / presentation readers. */
export const getAthleteProfile = cache(async (athleteId: string) => {
  return prisma.athleteProfile.findUnique({ where: { id: athleteId } });
});

/**
 * One versioned JSON column of the athlete profile, patched the Prisma way:
 * an absent key leaves the column untouched, an explicit null clears it.
 *
 * Shared by the three blobs — equipment, practiced sports and training
 * availability — which otherwise repeat the same ternary three times.
 */
function jsonBlobPatch(
  key:
    | 'equipment'
    | 'practicedSports'
    | 'trainingAvailability'
    | 'trainingBackground'
    | 'notificationPrefs'
    | 'featurePrefs',
  value: Prisma.InputJsonValue | typeof Prisma.JsonNull | null | undefined,
): Record<string, Prisma.InputJsonValue | typeof Prisma.JsonNull> {
  if (value === undefined) {
    return {};
  }
  return { [key]: value === null ? Prisma.JsonNull : value };
}

export async function upsertAthleteProfile(
  athleteId: string,
  data: {
    heightCm?: number | null;
    targetWeightKg?: number | null;
    birthDate?: Date | null;
    sex?: AthleteSex | null;
    ftpW?: number | null;
    maxHr?: number | null;
    lthr?: number | null;
    runThresholdPaceSecPerKm?: number | null;
    runEasyPaceSecPerKm?: number | null;
    swimCssSecPer100m?: number | null;
    defaultPoolLengthM?: number | null;
    homeLocationLabel?: string | null;
    homeLocationLat?: number | null;
    homeLocationLng?: number | null;
    context?: string | null;
    thresholdsSyncedAt?: Date | null;
    sleepTargetMinutes?: number | null;
    sleepBedtimeTargetMin?: number | null;
    equipment?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
    practicedSports?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
    trainingAvailability?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
    trainingBackground?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
    notificationPrefs?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
    featurePrefs?: Prisma.InputJsonValue | typeof Prisma.JsonNull | null;
    displayMode?: DisplayMode;
    hrZoneMethod?: HrZoneMethod;
    hrZoneMethodSince?: string | null;
    hrZoneMethodBefore?: HrZoneMethod | null;
  },
) {
  const {
    equipment,
    practicedSports,
    trainingAvailability,
    trainingBackground,
    notificationPrefs,
    featurePrefs,
    ...rest
  } = data;
  const payload = {
    ...rest,
    ...jsonBlobPatch('equipment', equipment),
    ...jsonBlobPatch('practicedSports', practicedSports),
    ...jsonBlobPatch('trainingAvailability', trainingAvailability),
    ...jsonBlobPatch('trainingBackground', trainingBackground),
    ...jsonBlobPatch('notificationPrefs', notificationPrefs),
    ...jsonBlobPatch('featurePrefs', featurePrefs),
  };

  // Every AthleteProfile row now carries a required clerkUserId — there is no
  // longer a placeholder value an upsert's create branch could invent. The
  // multi-tenant migration guarantees this row already exists; a real create
  // path belongs to `getCurrentAthleteId()`'s lazy provisioning instead.
  return prisma.athleteProfile.update({
    where: { id: athleteId },
    data: payload,
  });
}

export async function createThresholdSnapshot(
  athleteId: string,
  data: {
    source: string;
    ftpW?: number | null;
    lthr?: number | null;
    runThresholdPaceSecPerKm?: number | null;
    swimCssSecPer100m?: number | null;
  },
) {
  return prisma.athleteThresholdSnapshot.create({
    data: { profileId: athleteId, ...data },
  });
}

export async function getThresholdSnapshots(athleteId: string, limit = 12) {
  return prisma.athleteThresholdSnapshot.findMany({
    where: { profileId: athleteId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

export async function getActiveTrainingPlan(athleteId: string) {
  return prisma.trainingPlan.findFirst({
    where: { athleteId, status: 'ACTIVE' },
    include: planWeekInclude,
    orderBy: { createdAt: 'desc' },
  });
}

export async function archiveActiveTrainingPlans(athleteId: string) {
  return prisma.trainingPlan.updateMany({
    where: { athleteId, status: 'ACTIVE' },
    data: { status: 'ARCHIVED' },
  });
}

export async function createTrainingPlan(
  athleteId: string,
  data: Omit<Prisma.TrainingPlanUncheckedCreateInput, 'athleteId'> & {
    weeks: Omit<Prisma.PlanWeekUncheckedCreateInput, 'planId'>[];
  },
) {
  const { weeks, ...planData } = data;
  return prisma.trainingPlan.create({
    data: {
      ...planData,
      athleteId,
      weeks: { create: weeks },
    },
    include: planWeekInclude,
  });
}

export async function archiveTrainingPlan(athleteId: string, id: string) {
  const { count } = await prisma.trainingPlan.updateMany({
    where: { id, athleteId },
    data: { status: 'ARCHIVED' },
  });
  if (count === 0) {
    return null;
  }
  return prisma.trainingPlan.findUnique({ where: { id }, include: planWeekInclude });
}
