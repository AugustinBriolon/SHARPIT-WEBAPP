import type { ActivityType, SessionIntensity } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import {
  parseEndurancePrescription,
  type EndurancePrescription,
  type EnduranceStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import { athleteTimeZone, localDayAndMinute } from '@sharpit/server/lib/athlete-time-zone';
import {
  apnsConfigFor,
  isTokenExpiredOrInvalid,
  sendApnsNotification,
  type ApnsPayload,
} from '@sharpit/server/lib/push/apns';
import { sessionLabel } from '@sharpit/server/lib/push/session-alerts';
import { redis } from '@sharpit/server/lib/redis';

/**
 * The Live Activities the server starts on a locked iPhone with a push-to-start token (ADR-182):
 * « Séance du jour » an hour before a planned session that has a start time, « Jour de course »
 * on race morning. The attributes are the app's `SessionDayAttributes` / `RaceDayAttributes`:
 * every key here is a Swift property name, dates are Unix seconds.
 */
export const LIVE_ACTIVITY_KINDS = ['session-day', 'race-day'] as const;
export type LiveActivityKind = (typeof LIVE_ACTIVITY_KINDS)[number];

/** A session starting this far ahead is announced: within the window of one cron run. */
export const SESSION_LEAD_MIN = 60;
/** The cron's period; each session falls in exactly one run's window. */
export const CRON_PERIOD_MIN = 15;
/** Race morning: the activity starts in the run that covers this local minute (06:00). */
export const RACE_MORNING_MINUTE = 6 * 60;
/** The summary stays this long after the planned end, then iOS takes it away. */
const LINGER_SEC = 30 * 60;
const CLAIM_TTL_SECONDS = 2 * 24 * 3600;

export type ProfileBlock = { work: boolean; seconds: number };

/** The session's shape for its profile; empty as soon as a step has no time (a distance, a lap). */
export function sessionBlocks(prescription: EndurancePrescription | null): ProfileBlock[] {
  if (!prescription) {
    return [];
  }
  const steps: EnduranceStep[] = prescription.blocks.flatMap((block) =>
    block.kind === 'step'
      ? [block.step]
      : Array.from({ length: block.iterations }, () => block.steps).flat(),
  );
  if (steps.some((step) => step.duration.type !== 'time')) {
    return [];
  }
  return steps.map((step) => ({
    work: step.kind === 'interval',
    seconds: step.duration.type === 'time' ? step.duration.seconds : 0,
  }));
}

/** « HH:mm » as minutes of the day, or null for anything else. */
export function minuteOf(startTime: string | null): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(startTime ?? '');
  if (!match) {
    return null;
  }
  const minute = Number(match[1]) * 60 + Number(match[2]);
  return minute < 24 * 60 ? minute : null;
}

/**
 * True when a session starting at `startMinute` is announced by the run at `nowMinute`: any run
 * in the hour before it, so a session added or moved late is still announced (the claim in
 * `startSessions` keeps it to once).
 */
export function isInSessionWindow(startMinute: number, nowMinute: number): boolean {
  const ahead = startMinute - nowMinute;
  return ahead > 0 && ahead <= SESSION_LEAD_MIN;
}

/**
 * Between runs that find nothing to start, the cron leaves the database asleep (Neon scales to
 * zero after 5 minutes, and a run every quarter of an hour kept it awake 9 hours a day). A full
 * run stores the next moment one could act; earlier runs skip the database. Daytime runs still
 * look at least every half hour, for sessions added since; at night, not before 06:00.
 */
const QUIET_UNTIL_KEY = 'live-activity:quiet-until';
const DAY_RECHECK_MIN = 30;
const DAY_START_MINUTE = 6 * 60;
const DAY_END_MINUTE = 22 * 60;

/** Minutes from `minute` (athlete-local) until the next time a run must read the database. */
export function minutesUntilNextCheck(input: {
  minute: number;
  /** Start minutes of today's sessions still to come, and of tomorrow's (as minute + 1440). */
  sessionStarts: readonly number[];
}): number {
  const { minute } = input;
  const recheck =
    minute >= DAY_START_MINUTE && minute < DAY_END_MINUTE
      ? DAY_RECHECK_MIN
      : (DAY_START_MINUTE - minute + 24 * 60) % (24 * 60) || 24 * 60;
  const dues = input.sessionStarts
    .map((start) => start - SESSION_LEAD_MIN - minute)
    .filter((due) => due > 0);
  return Math.min(recheck, ...dues);
}

/** True while a run may leave the database asleep. Without Redis, never. */
export async function isQuiet(now: Date = new Date()): Promise<boolean> {
  if (!redis) {
    return false;
  }
  const until = await redis.get<number>(QUIET_UNTIL_KEY).catch(() => null);
  return typeof until === 'number' && now.getTime() < until;
}

/** Wakes the next run: a new device token, or anything else the quiet window did not see. */
export async function endLiveActivityQuiet(): Promise<void> {
  await redis?.del(QUIET_UNTIL_KEY).catch(() => undefined);
}

/** The app's `V1ActivityType.emoji`, for the alert that comes with the start. */
const SPORT_EMOJI: Partial<Record<ActivityType, string>> = {
  RUN: '🏃',
  BIKE: '🚴',
  SWIM: '🏊',
  STRENGTH: '🏋️',
  HIKE: '🥾',
  TRIATHLON: '🏅',
};

export type SessionDayInput = {
  id: string;
  type: ActivityType;
  intensity: SessionIntensity | null;
  title: string | null;
  durationMin: number | null;
  isKey: boolean;
  endurancePrescription: unknown;
};

/** The push-to-start of « Séance du jour ». */
export function sessionDayStart(session: SessionDayInput, startsAt: Date, now: Date): ApnsPayload {
  const title = session.title?.trim() || sessionLabel(session);
  const detail = session.durationMin ? `${session.durationMin} min` : '';
  const startSec = Math.floor(startsAt.getTime() / 1000);
  const endSec = startSec + (session.durationMin ?? 60) * 60;
  return {
    aps: {
      event: 'start',
      timestamp: Math.floor(now.getTime() / 1000),
      'attributes-type': 'SessionDayAttributes',
      attributes: {
        sessionId: session.id,
        sport: session.type,
        title,
        detail,
        startsAt: startSec,
        isKey: session.isKey,
        blocks: sessionBlocks(parseEndurancePrescription(session.endurancePrescription)),
      },
      'content-state': {},
      'stale-date': endSec,
      'dismissal-date': endSec + LINGER_SEC,
      alert: {
        // A session reminder opens on its sport's emoji (SHARPIT-WEBAPP ADR-170).
        title: `${SPORT_EMOJI[session.type] ?? '📅'} Ta séance dans ${Math.max(1, Math.round((startsAt.getTime() - now.getTime()) / 60_000))} min`,
        body: title,
      },
    },
  };
}

type ProjectionLeg = { kind?: unknown; sec?: unknown };
const LEG_SPORT: Record<string, ActivityType> = { swim: 'SWIM', bike: 'BIKE', run: 'RUN' };

export type RaceDayInput = {
  id: string;
  title: string;
  targetSeconds: number | null;
  frozenProjection: unknown;
};

/** The push-to-start of « Jour de course »: the eve's projection leg by leg, transitions left out. */
export function raceDayStart(goal: RaceDayInput, endOfDay: Date, now: Date): ApnsPayload {
  const projection = (goal.frozenProjection ?? {}) as { finishSec?: unknown; legs?: unknown };
  const legs = (Array.isArray(projection.legs) ? (projection.legs as ProjectionLeg[]) : [])
    .filter(
      (leg) => typeof leg.kind === 'string' && leg.kind in LEG_SPORT && typeof leg.sec === 'number',
    )
    .map((leg) => ({
      sport: LEG_SPORT[leg.kind as string],
      seconds: Math.round(leg.sec as number),
    }));
  const finishSec =
    typeof projection.finishSec === 'number' ? Math.round(projection.finishSec) : null;
  const attributes: Record<string, unknown> = { goalId: goal.id, title: goal.title, legs };
  if (finishSec !== null) {
    attributes.finishSec = finishSec;
  }
  if (goal.targetSeconds) {
    attributes.targetSec = goal.targetSeconds;
  }
  return {
    aps: {
      event: 'start',
      timestamp: Math.floor(now.getTime() / 1000),
      'attributes-type': 'RaceDayAttributes',
      attributes,
      'content-state': {},
      'dismissal-date': Math.floor(endOfDay.getTime() / 1000),
      alert: { title: '🏅 C’est le jour J', body: goal.title },
    },
  };
}

/** Claims a start once: true the first time. Without Redis (local development) every call may. */
async function firstTime(key: string): Promise<boolean> {
  if (!redis) {
    return true;
  }
  return (await redis.set(key, 1, { nx: true, ex: CLAIM_TTL_SECONDS })) === 'OK';
}

type Token = { token: string; environment: string };

/**
 * The update tokens of the « Séance du jour » activities iOS started, scored by the session's start
 * (Unix seconds). A start push cannot take the activity away: iOS reads `dismissal-date` on an end
 * event only, so without an end the card stayed for hours after its countdown reached zero.
 */
const SESSION_ENDS_KEY = 'live-activity:session-ends';

/** Ends « Séance du jour » now and takes it off the lock screen at once. */
export function sessionDayEnd(now: Date): ApnsPayload {
  const nowSec = Math.floor(now.getTime() / 1000);
  return {
    aps: { event: 'end', timestamp: nowSec, 'content-state': {}, 'dismissal-date': nowSec },
  };
}

/** A member of the ends set: plain text, so Upstash hands it back as it was written. */
export function sessionEndMember(token: string, environment: string): string {
  return `${environment}|${token}`;
}

export function parseSessionEndMember(member: unknown): Token | null {
  const [environment, token] = String(member).split('|');
  return environment && token ? { environment, token } : null;
}

/** Remembers an activity's update token until its session starts. Without Redis, nothing. */
export async function rememberSessionDayEnd(token: string, environment: string, startsAt: number) {
  if (!redis) {
    return;
  }
  await redis.zadd(SESSION_ENDS_KEY, {
    score: startsAt,
    member: sessionEndMember(token, environment),
  });
}

/** One cron run: ends every « Séance du jour » whose session has started. */
export async function sendLiveActivityEnds(now: Date = new Date()): Promise<number> {
  if (!redis) {
    return 0;
  }
  const due = await redis.zrange<string[]>(SESSION_ENDS_KEY, 0, Math.floor(now.getTime() / 1000), {
    byScore: true,
  });
  if (due.length === 0) {
    return 0;
  }
  await redis.zrem(SESSION_ENDS_KEY, ...due);
  const tokens = due.flatMap((member) => parseSessionEndMember(member) ?? []);
  return sendToTokens(tokens, sessionDayEnd(now));
}

/** Sends to each token; a token APNs says is gone is deleted. Never throws. */
async function sendToTokens(tokens: readonly Token[], payload: ApnsPayload): Promise<number> {
  let sent = 0;
  for (const { token, environment } of tokens) {
    const delivery = await sendApnsNotification({
      deviceToken: token,
      payload,
      config: apnsConfigFor(environment),
    });
    if (delivery.success) {
      sent += 1;
      continue;
    }
    console.warn('[live-activity] APNs refused', {
      environment,
      status: delivery.status,
      reason: delivery.reason,
    });
    if (isTokenExpiredOrInvalid(delivery.status, delivery.reason)) {
      await prisma.liveActivityToken.deleteMany({ where: { token } }).catch(() => {});
    }
  }
  return sent;
}

/** One cron run: every athlete holding a token, on their own clock. */
export async function sendLiveActivityStarts(now: Date = new Date()) {
  const tokens = await prisma.liveActivityToken.findMany({
    where: { athlete: { deletedAt: null } },
    select: { athleteId: true, kind: true, token: true, environment: true },
  });
  const byAthlete = new Map<string, { session: Token[]; race: Token[] }>();
  for (const row of tokens) {
    const entry = byAthlete.get(row.athleteId) ?? { session: [], race: [] };
    (row.kind === 'race-day' ? entry.race : entry.session).push(row);
    byAthlete.set(row.athleteId, entry);
  }

  const summary = { sessionDay: 0, raceDay: 0 };
  // With no token at all, nothing can start before a device registers one (which ends the quiet).
  let quietMinutes = 24 * 60;
  for (const [athleteId, entry] of byAthlete) {
    const { dayId, minute } = localDayAndMinute(now, await athleteTimeZone(athleteId));
    const day = new Date(`${dayId}T00:00:00.000Z`);
    let sessionStarts: number[] = [];
    if (entry.session.length > 0) {
      const run = await startSessions(athleteId, day, minute, now, entry.session);
      summary.sessionDay += run.sent;
      sessionStarts = run.upcoming;
    }
    quietMinutes = Math.min(quietMinutes, minutesUntilNextCheck({ minute, sessionStarts }));
    if (
      entry.race.length > 0 &&
      minute >= RACE_MORNING_MINUTE &&
      minute < RACE_MORNING_MINUTE + CRON_PERIOD_MIN
    ) {
      summary.raceDay += await startRace(athleteId, day, minute, now, entry.race);
    }
  }
  await redis
    ?.set(QUIET_UNTIL_KEY, now.getTime() + quietMinutes * 60_000, { ex: 24 * 3600 })
    .catch(() => undefined);
  return { ...summary, quietMinutes };
}

async function startSessions(
  athleteId: string,
  day: Date,
  minute: number,
  now: Date,
  tokens: Token[],
): Promise<{ sent: number; upcoming: number[] }> {
  const nextDay = new Date(day.getTime() + 24 * 3600 * 1000);
  const sessions = await prisma.plannedSession.findMany({
    where: {
      athleteId,
      date: { gte: day, lte: nextDay },
      completed: false,
      activityId: null,
      startTime: { not: null },
    },
    select: {
      date: true,
      id: true,
      type: true,
      intensity: true,
      title: true,
      durationMin: true,
      isKey: true,
      startTime: true,
      endurancePrescription: true,
      brickOrder: true,
    },
  });
  let sent = 0;
  const upcoming: number[] = [];
  for (const session of sessions) {
    const clock = minuteOf(session.startTime);
    // A brick's later legs follow the first: one activity for the start of it all.
    if (clock === null || (session.brickOrder ?? 0) > 0) {
      continue;
    }
    const startMinute = session.date.getTime() > day.getTime() ? clock + 24 * 60 : clock;
    upcoming.push(startMinute);
    if (!isInSessionWindow(startMinute, minute)) {
      continue;
    }
    if (!(await firstTime(`live-activity:session:${session.id}`))) {
      continue;
    }
    const startsAt = new Date(now.getTime() + (startMinute - minute) * 60_000);
    sent += await sendToTokens(tokens, sessionDayStart(session, startsAt, now));
  }
  return { sent, upcoming };
}

async function startRace(athleteId: string, day: Date, minute: number, now: Date, tokens: Token[]) {
  const nextDay = new Date(day.getTime() + 24 * 3600 * 1000);
  const race = await prisma.goal.findFirst({
    where: { athleteId, kind: 'RACE', achieved: false, targetDate: { gte: day, lt: nextDay } },
    orderBy: { priority: 'asc' },
    select: { id: true, title: true, targetSeconds: true, frozenProjection: true },
  });
  if (!race || !(await firstTime(`live-activity:race:${race.id}`))) {
    return 0;
  }
  const endOfDay = new Date(now.getTime() + (24 * 60 - minute) * 60_000);
  return sendToTokens(tokens, raceDayStart(race, endOfDay, now));
}
