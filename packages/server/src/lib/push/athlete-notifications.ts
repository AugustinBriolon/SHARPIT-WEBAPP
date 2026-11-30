import { addTrainingDays, trainingDayIdForNow } from '@sharpit/core/training/training-day';
import { mondayOf } from '@sharpit/app/lib/plan/training-week';
import { countsAsKey } from '@sharpit/app/lib/planned-session/key-sessions';
import { prisma } from '@sharpit/db/client';
import { resolveNotificationPrefs } from '@sharpit/server/lib/notifications/notification-prefs';
import { sendPushToAthlete } from '@sharpit/server/lib/push/athlete-push';
import { redis } from '@sharpit/server/lib/redis';
import { loadWeekProgress } from '@sharpit/server/lib/planned-session/adherence/plan-adherence-service';
import { postSessionCheckInFor } from '@sharpit/server/lib/post-session/post-session-check-in-service';
import { postToCoachInbox } from '@sharpit/server/lib/coach/coach-inbox';
import {
  missedSessionAlert,
  missedSessionLabel,
  sessionDoneAlert,
  type NextPlannedSession,
} from '@sharpit/server/lib/push/session-alerts';
import { resolveAthleteLocale, type AthleteLocale } from '@sharpit/shared/locale';

/** The notification categories whose buttons answer the post-session question (iOS registers them). */
export const SESSION_CHECK_IN_CATEGORY = {
  pain: 'SESSION_CHECK_IN_PAIN',
  feeling: 'SESSION_CHECK_IN_FEELING',
} as const;

/** Where a tap on each push lands in the app. */
export const WEEKLY_REVIEW_PATH = '/plan/review';
export const SOURCES_PATH = '/settings/sources';
/** Opens « Ajuster le planning » with the miss said, as « Rattraper ma semaine » does. */
export const CATCH_UP_PATH = '/plan/catch-up';
export const activityPath = (activityId: string) => `/activity/${activityId}`;

/** A source to reconnect is said at most this often: a warning repeated daily is noise. */
const RECONNECT_ALERT_TTL_SECONDS = 3 * 24 * 3600;
const WEEKLY_REVIEW_ALERT_TTL_SECONDS = 8 * 24 * 3600;
/** Outlives the window a session is announced in (today and yesterday). */
const SESSION_DONE_ALERT_TTL_SECONDS = 3 * 24 * 3600;
const MISSED_SESSION_ALERT_TTL_SECONDS = 3 * 24 * 3600;

type NotificationKind =
  'weeklyReview' | 'syncAlerts' | 'sessionDone' | 'missedSession' | 'targetStrain';

/** Once per training day when strain first enters/exceeds the target band. */
const TARGET_STRAIN_ALERT_TTL_SECONDS = 24 * 3600;

/** The language to say it in when the athlete wants this push, else null (ADR-096). */
async function wantedIn(athleteId: string, kind: NotificationKind): Promise<AthleteLocale | null> {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: { notificationPrefs: true, deletedAt: true, locale: true },
  });
  if (!profile || profile.deletedAt || !resolveNotificationPrefs(profile.notificationPrefs)[kind]) {
    return null;
  }
  return resolveAthleteLocale(profile.locale);
}

/**
 * Claims the right to send once: true the first time `key` is seen within `ttl`. Without Redis
 * (local development) every call may send.
 */
async function firstTime(key: string, ttlSeconds: number): Promise<boolean> {
  if (!redis) {
    return true;
  }
  return (await redis.set(key, 1, { nx: true, ex: ttlSeconds })) === 'OK';
}

const WEEKLY_REVIEW_ALERT: Record<AthleteLocale, { title: string; body: string }> = {
  fr: {
    title: 'Ta semaine en revue est prête',
    body: 'Le bilan et la suite sont prêts.',
  },
  en: {
    title: 'Your week in review is ready',
    body: 'The review and what’s next are ready.',
  },
};

/** The same moment kept in the coach's inbox, where the athlete can answer it (ADR-155). */
const WEEKLY_REVIEW_INBOX: Record<AthleteLocale, { text: string; action: string }> = {
  fr: {
    text: 'Ta semaine en revue est prête : ce qui a marché, ce qui a coincé et la suite. Dis-moi si quelque chose change pour la semaine qui vient.',
    action: 'Voir le bilan',
  },
  en: {
    text: 'Your week in review is ready: what worked, what got in the way and what comes next. Tell me if anything changes for the week ahead.',
    action: 'See the review',
  },
};

/** « Ta semaine en revue est prête » — once per week, for an athlete who wants it. */
export async function notifyWeeklyReviewReady(athleteId: string, weekStart: string) {
  const locale = await wantedIn(athleteId, 'weeklyReview');
  if (!locale) {
    return;
  }
  if (
    !(await firstTime(
      `push:weekly-review:${athleteId}:${weekStart}`,
      WEEKLY_REVIEW_ALERT_TTL_SECONDS,
    ))
  ) {
    return;
  }
  const delivery = await sendPushToAthlete(athleteId, {
    aps: {
      alert: WEEKLY_REVIEW_ALERT[locale],
      sound: 'default',
      'thread-id': 'weekly-review',
      category: 'WEEKLY_REVIEW',
    },
    url: WEEKLY_REVIEW_PATH,
  });
  console.info('[push] weekly review', delivery);
  await postToCoachInbox(athleteId, {
    kind: 'weekly',
    key: `weekly:${weekStart}`,
    text: WEEKLY_REVIEW_INBOX[locale].text,
    action: { label: WEEKLY_REVIEW_INBOX[locale].action, url: WEEKLY_REVIEW_PATH },
  });
}

/**
 * « Séance dans la boîte · 92 % du plan » once synced activities were linked to planned sessions —
 * the feedback within the hour after the session (E1). Only a session of today or yesterday: a
 * history import links weeks of sessions and none of them is news. Each session once.
 */
export async function notifySessionsDone(
  athleteId: string,
  sessionIds: readonly string[],
  today: string = trainingDayIdForNow(),
) {
  const locale = sessionIds.length === 0 ? null : await wantedIn(athleteId, 'sessionDone');
  if (!locale) {
    return;
  }
  const recentDays = new Set([today, addTrainingDays(today, -1)]);
  const linked = await prisma.plannedSession.findMany({
    where: { id: { in: [...sessionIds] }, athleteId, activityId: { not: null } },
    select: {
      id: true,
      date: true,
      durationMin: true,
      activityId: true,
      activity: { select: { duration: true } },
    },
  });
  const counted: typeof linked = [];
  for (const session of linked) {
    if (
      recentDays.has(dayOf(session.date)) &&
      (await firstTime(`push:session-done:${session.id}`, SESSION_DONE_ALERT_TTL_SECONDS))
    ) {
      counted.push(session);
    }
  }
  const [first] = counted;
  if (!first?.activityId) {
    return;
  }
  const alert = sessionDoneAlert(
    counted.map((session) => ({
      plannedMin: session.durationMin,
      doneSec: session.activity?.duration ?? null,
    })),
    await nextPlannedSession(athleteId, today),
    today,
    await loadWeekProgress(athleteId, today),
    locale,
  );
  // The one question owed for this session rides on the push, answerable from the
  // notification's buttons (ADR-153); without one, the push stays as it was.
  const checkIn = await postSessionCheckInFor(athleteId, first.activityId, locale);
  const delivery = await sendPushToAthlete(athleteId, {
    aps: {
      alert: checkIn ? { ...alert, subtitle: checkIn.question } : alert,
      sound: 'default',
      'thread-id': 'session-done',
      category: checkIn ? SESSION_CHECK_IN_CATEGORY[checkIn.kind] : 'SESSION_DONE',
    },
    url: activityPath(first.activityId),
    ...(checkIn ? { checkIn } : {}),
  });
  console.info('[push] session done', delivery);
}

/**
 * « Dommage pour hier » — yesterday's key sessions that nothing counted for, said once, with
 * « Ajuster le planning » one tap away (F1). Quiet about an optional session (F2), when the athlete
 * trained anyway (another sport, a session the plan did not pair) and about a recovery session,
 * which nothing needs to make up.
 */
export async function notifyMissedSessions(
  athleteId: string,
  today: string = trainingDayIdForNow(),
) {
  const locale = await wantedIn(athleteId, 'missedSession');
  if (!locale) {
    return;
  }
  const yesterday = addTrainingDays(today, -1);
  const day = {
    gte: new Date(`${yesterday}T00:00:00.000Z`),
    lt: new Date(`${today}T00:00:00.000Z`),
  };
  const missed = await missedKeySessions(athleteId, yesterday);
  if (
    missed.length === 0 ||
    (await prisma.activity.count({ where: { athleteId, date: day } })) > 0
  ) {
    return;
  }
  if (
    !(await firstTime(
      `push:missed-session:${athleteId}:${yesterday}`,
      MISSED_SESSION_ALERT_TTL_SECONDS,
    ))
  ) {
    return;
  }
  const alert = missedSessionAlert(missed, locale);
  const delivery = await sendPushToAthlete(athleteId, {
    aps: {
      alert,
      sound: 'default',
      'thread-id': 'missed-session',
      category: 'MISSED_SESSION',
    },
    url: CATCH_UP_PATH,
    catchUp: { label: missedSessionLabel(missed, locale), day: yesterday },
  });
  console.info('[push] missed session', delivery);
  await postToCoachInbox(athleteId, {
    kind: 'missed',
    key: `missed:${yesterday}`,
    text: `${alert.title}. ${alert.body}`,
    action: {
      label: locale === 'en' ? 'Catch up my week' : 'Rattraper ma semaine',
      url: CATCH_UP_PATH,
      catchUp: { label: missedSessionLabel(missed, locale), day: yesterday },
    },
  });
}

/** Yesterday's sessions nothing counted for, the key ones only — all of them in a week with none. */
async function missedKeySessions(athleteId: string, yesterday: string) {
  const missed = await prisma.plannedSession.findMany({
    where: {
      athleteId,
      date: new Date(`${yesterday}T00:00:00.000Z`),
      activityId: null,
      completed: false,
      OR: [{ intensity: null }, { intensity: { not: 'RECOVERY' } }],
    },
    orderBy: [{ startTime: 'asc' }, { brickOrder: 'asc' }],
    select: { type: true, intensity: true, brickGroupId: true, isKey: true },
  });
  if (missed.length === 0) {
    return missed;
  }
  const monday = mondayOf(yesterday);
  const weekHasKeys =
    (await prisma.plannedSession.count({
      where: {
        athleteId,
        isKey: true,
        date: {
          gte: new Date(`${monday}T00:00:00.000Z`),
          lt: new Date(`${addTrainingDays(monday, 7)}T00:00:00.000Z`),
        },
      },
    })) > 0;
  return missed.filter((session) => countsAsKey(session, weekHasKeys));
}

/** The first planned session from today on that no activity has counted for yet. */
async function nextPlannedSession(
  athleteId: string,
  today: string,
): Promise<NextPlannedSession | null> {
  const next = await prisma.plannedSession.findFirst({
    where: {
      athleteId,
      activityId: null,
      completed: false,
      date: { gte: new Date(`${today}T00:00:00.000Z`) },
    },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { brickOrder: 'asc' }],
    select: { type: true, intensity: true, date: true },
  });
  return next ? { type: next.type, intensity: next.intensity, day: dayOf(next.date) } : null;
}

/** A `@db.Date` column, as the training day it stands for. */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Tells the athlete which sources stopped syncing — each at most every three days. */
export async function notifySourcesToReconnect(athleteId: string, providers: readonly string[]) {
  const locale = providers.length === 0 ? null : await wantedIn(athleteId, 'syncAlerts');
  if (!locale) {
    return;
  }
  const fresh: string[] = [];
  for (const provider of reconnectableSources(providers)) {
    if (await firstTime(`push:reconnect:${athleteId}:${provider}`, RECONNECT_ALERT_TTL_SECONDS)) {
      fresh.push(provider);
    }
  }
  if (fresh.length === 0) {
    return;
  }
  const delivery = await sendPushToAthlete(athleteId, {
    aps: {
      alert: reconnectAlert(fresh, locale),
      sound: 'default',
      'thread-id': 'sync-alerts',
      category: 'SYNC_RECONNECT',
    },
    url: SOURCES_PATH,
  });
  console.info('[push] reconnect', fresh, delivery);
}

/**
 * The sources as the athlete knows them: Garmin's health and activity syncs are one Garmin.
 */
export function reconnectableSources(providers: readonly string[]): string[] {
  return [...new Set(providers.map((provider) => provider.replace(/ activities$/i, '')))];
}

export function reconnectAlert(
  sources: readonly string[],
  locale: AthleteLocale = 'fr',
): { title: string; body: string } {
  const and = locale === 'en' ? 'and' : 'et';
  const names =
    sources.length === 1
      ? sources[0]
      : `${sources.slice(0, -1).join(', ')} ${and} ${sources[sources.length - 1]}`;
  const one = sources.length === 1;
  if (locale === 'en') {
    return {
      title: `${names} got disconnected`,
      body: `Reconnect ${one ? 'it' : 'them'} in Data sources, or your data stops reaching me.`,
    };
  }
  return {
    title: `${names} ${one ? 's’est déconnecté' : 'se sont déconnectés'}`,
    body: `Reconnecte-${one ? 'le' : 'les'} dans Sources de données, sinon tes données ne m’arrivent plus.`,
  };
}

/**
 * « Cible du jour atteinte » when today’s strain first enters or exceeds the target band
 * (ADR-079). Once per training day. Callers: athlete-state orchestrator after activity sync.
 * API: APNs category TARGET_STRAIN → Today. Pref: notificationPrefs.targetStrain.
 */
export async function notifyTargetStrainReached(
  athleteId: string,
  trainingDayId: string = trainingDayIdForNow(),
) {
  const locale = await wantedIn(athleteId, 'targetStrain');
  if (!locale) {
    return;
  }

  const { loadV1DayScores } = await import('@sharpit/server/lib/presentation/v1/day-scores');
  const scores = await loadV1DayScores(athleteId, trainingDayId).catch((error) => {
    console.error('[push] target-strain scores', athleteId, error);
    return null;
  });
  const band = scores?.targetBand;
  if (!band || (band.status !== 'within' && band.status !== 'above')) {
    return;
  }
  // Claim only after the band is reached — otherwise a below day would burn the slot.
  if (
    !(await firstTime(
      `push:target-strain:${athleteId}:${trainingDayId}`,
      TARGET_STRAIN_ALERT_TTL_SECONDS,
    ))
  ) {
    return;
  }

  const range = `${band.low}–${band.high}`;
  const statusLine =
    locale === 'en'
      ? `${band.status === 'above' ? 'Above' : 'Within'} the band (${range}).`
      : `${band.status === 'above' ? 'Au-dessus de la bande' : 'Dans la bande'} (${range}).`;
  const delivery = await sendPushToAthlete(athleteId, {
    aps: {
      alert: {
        title: locale === 'en' ? 'Today’s target reached' : 'Cible du jour atteinte',
        body: statusLine,
      },
      sound: 'default',
      'thread-id': 'target-strain',
      category: 'TARGET_STRAIN',
    },
    url: '/today',
    trainingDayId,
  });
  console.info('[push] target strain', delivery);
}

/**
 * Wakes the athlete's app after a sync so its widgets show what came in: a silent push, no
 * alert, that the app answers by reading today again. Never throws.
 */
export async function wakeAppForWidgets(athleteId: string) {
  await sendPushToAthlete(athleteId, {
    aps: { 'content-available': 1 },
    refresh: 'today',
  }).catch((error) => console.error('[push] widget refresh', athleteId, error));
}
