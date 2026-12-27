import type { SessionIntensity } from '@prisma/client';
import { addTrainingDays, computeTrainingDayId } from '@sharpit/core/training/training-day';
import {
  chooseNextMorningCheck,
  choosePostSessionCheckIn,
  feelingAnswerValue,
  painAnswerSeverity,
  postSessionAdaptFocus,
  type MorningCheck,
  inAthleteVoice,
  type PostSessionAnswers,
  type PostSessionCheckIn,
} from '@sharpit/app/lib/post-session/post-session-check-in';
import {
  chooseHealthCheckIn,
  healthAdaptFocus,
  healthAnswerLevel,
  type HealthCheckIn,
} from '@sharpit/app/lib/health-grounds/check-in';
import { prisma } from '@sharpit/db/client';
import { syncManualActivityObservations } from '@sharpit/server/lib/observation/manual-observation-sync';
import { onWellnessSubmitted } from '@sharpit/server/lib/athlete-state/orchestrator';
import { recordPhysicalCheckin } from '@sharpit/server/lib/physical-health/record-checkin';
import {
  overnightCheck,
  type OvernightCheck,
} from '@sharpit/app/lib/physical-health/zone-follow-up';
import { athleteClock } from '@sharpit/server/lib/push/quiet-hours';
import { sessionName } from '@sharpit/server/lib/push/session-alerts';
import { updateActivity } from '@sharpit/server/lib/queries';
import {
  getHealthCheckins,
  getHealthGrounds,
  saveHealthCheckin,
} from '@sharpit/server/lib/queries/health-grounds';
import type { AthleteLocale } from '@sharpit/shared/locale';

/**
 * The post-session check-in, read and written (ADR-153): which question this session is owed,
 * what the athlete answered, and whether « Ajuster le planning » should open now. The rules are
 * in `@sharpit/app/lib/post-session/post-session-check-in`; this file only loads and stores.
 */

/** Above endurance: a session that a sore zone or heavy legs would not absorb. */
const DEMANDING_INTENSITIES = new Set<SessionIntensity>(['TEMPO', 'THRESHOLD', 'VO2MAX', 'RACE']);
const HARD_RPE = 7;
const LONG_SECONDS = 75 * 60;
/** « The next two days »: today's sessions still to do, tomorrow's and the day after's. */
const LOOKAHEAD_DAYS = 2;

export type PostSessionStatus = {
  checkIn: PostSessionCheckIn | null;
  /** What « Ajuster le planning » is opened with, or null when nothing needs adapting. */
  adaptFocus: string | null;
  /** The declared condition asked about, apart from `checkIn`: installed apps know no such kind. */
  health: HealthCheckIn | null;
};

export type PostSessionAnswer = {
  activityId: string;
  kind: 'pain' | 'feeling' | 'health';
  noteId?: string;
  /** The condition answered about. */
  groundKey?: string;
  /** A button's id; a pain may give its reading instead (the morning sheet's 0–10 scale). */
  answer?: string;
  severity?: number;
};

/** After a pain answer: whether it settled since last evening or rose (ADR-181). */
export type PostSessionAnswerStatus = PostSessionStatus & { overnight: OvernightCheck | null };

type SessionContext = {
  activity: { id: string; date: Date; feeling: string | null };
  name: string;
  /** Hard as planned or as felt, or long: a quiet condition is asked about after these only. */
  isDemanding: boolean;
};

async function loadSession(
  athleteId: string,
  activityId: string,
  locale: AthleteLocale,
): Promise<SessionContext | null> {
  const activity = await prisma.activity.findFirst({
    where: { id: activityId, athleteId, mergedIntoId: null },
    select: { id: true, date: true, feeling: true, type: true, rpe: true, duration: true },
  });
  if (!activity) {
    return null;
  }
  const planned = await prisma.plannedSession.findFirst({
    where: { athleteId, activityId },
    select: { type: true, intensity: true },
  });
  return {
    activity,
    name: sessionName(planned ?? { type: activity.type, intensity: null }, locale),
    isDemanding:
      (planned?.intensity != null && DEMANDING_INTENSITIES.has(planned.intensity)) ||
      (activity.rpe ?? 0) >= HARD_RPE ||
      (activity.duration ?? 0) >= LONG_SECONDS,
  };
}

function loadFollowedNotes(athleteId: string) {
  return prisma.physicalNote.findMany({
    where: { athleteId, resolvedAt: null, category: { in: ['PAIN', 'INJURY'] } },
    select: {
      id: true,
      title: true,
      category: true,
      status: true,
      severity: true,
      resolvedAt: true,
      checkins: { select: { createdAt: true, severity: true }, orderBy: { createdAt: 'asc' } },
    },
  });
}

type FollowedNote = Awaited<ReturnType<typeof loadFollowedNotes>>[number];

/**
 * The worst zone read since the session started, with its last reading before it. A zone with no
 * reading before the session has no « before »: it cannot be said to have got worse.
 */
export function painSinceSession(
  notes: readonly FollowedNote[],
  startedAt: Date,
): PostSessionAnswers['pain'] {
  let worst: PostSessionAnswers['pain'] = null;
  for (const note of notes) {
    const rated = note.checkins.filter((checkin) => checkin.severity !== null);
    const after = rated.filter((checkin) => checkin.createdAt >= startedAt).at(-1);
    if (!after || after.severity === null) {
      continue;
    }
    const before = rated.filter((checkin) => checkin.createdAt < startedAt).at(-1);
    if (!worst || after.severity > worst.after) {
      worst = { title: note.title, before: before?.severity ?? null, after: after.severity };
    }
  }
  return worst;
}

/** A key session, or one above endurance, still to do in the next two days. */
async function demandingSessionAhead(athleteId: string, today: string): Promise<boolean> {
  const upcoming = await prisma.plannedSession.findMany({
    where: {
      athleteId,
      activityId: null,
      completed: false,
      date: {
        gte: new Date(`${today}T00:00:00.000Z`),
        lte: new Date(`${addTrainingDays(today, LOOKAHEAD_DAYS)}T00:00:00.000Z`),
      },
    },
    select: { isKey: true, intensity: true },
  });
  return upcoming.some(
    (session) =>
      session.isKey || (session.intensity !== null && DEMANDING_INTENSITIES.has(session.intensity)),
  );
}

/** The question for the session-done push, or null when nothing is owed. */
export async function postSessionCheckInFor(
  athleteId: string,
  activityId: string,
  locale: AthleteLocale,
  now: Date = new Date(),
): Promise<PostSessionCheckIn | null> {
  const session = await loadSession(athleteId, activityId, locale);
  if (!session) {
    return null;
  }
  return choosePostSessionCheckIn({
    session: {
      activityId,
      startedAt: session.activity.date,
      feeling: session.activity.feeling,
      name: session.name,
    },
    notes: await loadFollowedNotes(athleteId),
    now,
    locale,
  });
}

/**
 * The next-morning check (ADR-181): the zone read at 3/10 or more yesterday, a day the athlete
 * trained, asked again this morning; filed under yesterday's last session, so the answer goes
 * through the same route as the post-session one. Null when none is owed.
 */
export async function nextMorningCheckFor(
  athleteId: string,
  locale: AthleteLocale,
  now: Date = new Date(),
): Promise<MorningCheck | null> {
  const { dayId, minute } = await athleteClock(athleteId, now);
  const yesterday = addTrainingDays(dayId, -1);
  const last = await prisma.activity.findFirst({
    where: {
      athleteId,
      mergedIntoId: null,
      date: { gte: new Date(`${yesterday}T00:00:00.000Z`), lt: new Date(`${dayId}T00:00:00.000Z`) },
    },
    orderBy: { date: 'desc' },
    select: { id: true },
  });
  const session = last ? await loadSession(athleteId, last.id, locale) : null;
  if (!session) {
    return null;
  }
  return chooseNextMorningCheck({
    session: { activityId: session.activity.id, name: session.name },
    notes: await loadFollowedNotes(athleteId),
    todayStartsAt: new Date(now.getTime() - minute * 60_000),
    locale,
  });
}

async function healthCheckInFor(
  athleteId: string,
  session: SessionContext,
  locale: AthleteLocale,
): Promise<HealthCheckIn | null> {
  const grounds = await getHealthGrounds(athleteId);
  if (grounds.length === 0) {
    return null;
  }
  return chooseHealthCheckIn({
    grounds,
    checkins: await getHealthCheckins(athleteId),
    activityId: session.activity.id,
    isDemanding: session.isDemanding,
    locale,
  });
}

async function recordHealthAnswer(athleteId: string, input: PostSessionAnswer): Promise<void> {
  const { activityId, groundKey = '', answer = '' } = input;
  if (healthAnswerLevel(groundKey, answer) === null) {
    throw new PostSessionAnswerError(400);
  }
  // Both must be the athlete's own: the key declared, the session theirs.
  const [declared, activity] = await Promise.all([
    getHealthGrounds(athleteId),
    prisma.activity.findFirst({ where: { id: activityId, athleteId }, select: { id: true } }),
  ]);
  if (!activity || !declared.some((ground) => ground.key === groundKey)) {
    throw new PostSessionAnswerError(404);
  }
  await saveHealthCheckin(athleteId, { activityId, groundKey, answer });
}

/** The question still owed and whether the answers given call for adapting the plan now. */
export async function postSessionStatus(
  athleteId: string,
  activityId: string,
  locale: AthleteLocale,
  now: Date = new Date(),
): Promise<PostSessionStatus | null> {
  const session = await loadSession(athleteId, activityId, locale);
  if (!session) {
    return null;
  }
  const notes = await loadFollowedNotes(athleteId);
  const checkIn = choosePostSessionCheckIn({
    session: {
      activityId,
      startedAt: session.activity.date,
      feeling: session.activity.feeling,
      name: session.name,
    },
    notes,
    now,
    locale,
  });
  const answers: PostSessionAnswers = {
    pain: painSinceSession(notes, session.activity.date),
    feeling: session.activity.feeling,
  };
  const health = await healthCheckInFor(athleteId, session, locale);
  if (answers.pain === null && answers.feeling === null && !health?.answered) {
    return { checkIn, adaptFocus: null, health };
  }
  const nextDemanding = await demandingSessionAhead(athleteId, computeTrainingDayId(now));
  // A sign from the body comes before how the session felt.
  const healthFocus = health?.answered
    ? healthAdaptFocus({
        key: health.key,
        answer: health.answered,
        sessionName: inAthleteVoice(session.name, locale),
        nextDemanding,
        locale,
      })
    : null;
  const adaptFocus =
    healthFocus ??
    postSessionAdaptFocus({ answers, sessionName: session.name, nextDemanding, locale });
  return { checkIn, adaptFocus, health };
}

export class PostSessionAnswerError extends Error {
  constructor(readonly status: 400 | 404) {
    super(status === 404 ? 'not found' : 'invalid answer');
  }
}

/**
 * Stores a button's answer where the activity screen stores it — a zone check-in, the session's
 * feeling — then reads the status back, so both paths react the same way.
 */
export async function recordPostSessionAnswer(
  athleteId: string,
  input: PostSessionAnswer,
  locale: AthleteLocale,
  now: Date = new Date(),
): Promise<PostSessionAnswerStatus> {
  let overnight: OvernightCheck | null = null;
  if (input.kind === 'pain') {
    const severity = input.severity ?? painAnswerSeverity(input.answer ?? '');
    if (severity === null || !input.noteId) {
      throw new PostSessionAnswerError(400);
    }
    const note = await recordPhysicalCheckin(athleteId, input.noteId, { severity, date: now });
    if (!note) {
      throw new PostSessionAnswerError(404);
    }
    overnight = overnightCheck(note.checkins);
  } else if (input.kind === 'health') {
    await recordHealthAnswer(athleteId, input);
  } else {
    const feeling = feelingAnswerValue(input.answer ?? '');
    if (feeling === null) {
      throw new PostSessionAnswerError(400);
    }
    const activity = await updateActivity(athleteId, input.activityId, { feeling });
    if (!activity) {
      throw new PostSessionAnswerError(404);
    }
    await syncManualActivityObservations(activity);
    await onWellnessSubmitted(athleteId, computeTrainingDayId(new Date(activity.date)));
  }
  const status = await postSessionStatus(athleteId, input.activityId, locale, now);
  if (!status) {
    throw new PostSessionAnswerError(404);
  }
  return { ...status, overnight };
}
