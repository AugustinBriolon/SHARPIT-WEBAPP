import { addTrainingDays } from '@sharpit/core/training/training-day';
import { mondayOf } from '@sharpit/app/lib/plan/training-week';
import { countsAsKey } from '@sharpit/app/lib/planned-session/key-sessions';
import { prisma } from '@sharpit/db/client';
import { resolveNotificationPrefs } from '@sharpit/server/lib/notifications/notification-prefs';
import { sendPushToAthlete } from '@sharpit/server/lib/push/athlete-push';
import {
  athleteClock,
  isQuietMinute,
  sendWhenAwake,
  type TimedDelivery,
} from '@sharpit/server/lib/push/quiet-hours';
import { redis } from '@sharpit/server/lib/redis';
import { englishCopy } from '@sharpit/server/lib/locale/translate-copy';
import { loadWeekProgress } from '@sharpit/server/lib/planned-session/adherence/plan-adherence-service';
import {
  nextMorningCheckFor,
  postSessionCheckInFor,
} from '@sharpit/server/lib/post-session/post-session-check-in-service';
import { postToCoachInbox } from '@sharpit/server/lib/coach/coach-inbox';
import {
  missedSessionAlert,
  missedSessionLabel,
  sessionDoneAlert,
  targetStrainLine,
  type NextPlannedSession,
} from '@sharpit/server/lib/push/session-alerts';
import { getThresholdApplyPreview } from '@sharpit/server/lib/threshold/threshold-service';
import type { ThresholdChange } from '@sharpit/app/lib/threshold/threshold-estimates';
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
/** Opens Seuils & repères, where the proposal is accepted or left. */
export const THRESHOLDS_PATH = '/settings/thresholds';
export const activityPath = (activityId: string) => `/activity/${activityId}`;
/** Opens the morning sheet over the app (ADR-181). */
export const MORNING_CHECK_PATH = '/zones/morning-check';

/** A source to reconnect is said at most this often: a warning repeated daily is noise. */
const RECONNECT_ALERT_TTL_SECONDS = 3 * 24 * 3600;
const WEEKLY_REVIEW_ALERT_TTL_SECONDS = 8 * 24 * 3600;
/** Outlives the window a session is announced in (today and yesterday). */
const SESSION_DONE_ALERT_TTL_SECONDS = 3 * 24 * 3600;
const MISSED_SESSION_ALERT_TTL_SECONDS = 3 * 24 * 3600;
const MORNING_CHECK_ALERT_TTL_SECONDS = 2 * 24 * 3600;

type NotificationKind =
  | 'weeklyReview'
  | 'syncAlerts'
  | 'sessionDone'
  | 'missedSession'
  | 'targetStrain'
  | 'thresholdProposal';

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

/**
 * Frees the claims of a push no device received, so the next sync tries again instead of the
 * news being lost. A push held for the morning counts as delivered.
 */
async function releaseWhenUndelivered(delivery: TimedDelivery, keys: readonly string[]) {
  if (!redis || delivery.deferred || delivery.sent > 0 || delivery.failed === 0) {
    return;
  }
  await Promise.all(keys.map((key) => redis?.del(key))).catch((error) =>
    console.error('[push] release claim', error),
  );
}

const WEEKLY_REVIEW_WORDS: Record<
  AthleteLocale,
  { title: string; body: string; sessions: (done: number, planned: number) => string }
> = {
  fr: {
    title: '📊 Ton bilan de la semaine est prêt',
    body: 'Ce qui a marché, ce qui a coincé, et la suite.',
    sessions: (done, planned) => `${done} séance${done > 1 ? 's' : ''} sur ${planned} faites.`,
  },
  en: {
    title: '📊 Your weekly review is ready',
    body: 'What worked, what didn’t, and what’s next.',
    sessions: (done, planned) => `${done} of ${planned} sessions done.`,
  },
};

/** « Ton bilan de la semaine est prêt » / « 4 séances sur 5 faites. Ce qui a marché… » */
export function weeklyReviewAlert(
  week: { done: number; planned: number } | null,
  locale: AthleteLocale = 'fr',
): { title: string; body: string } {
  const words = WEEKLY_REVIEW_WORDS[locale];
  const count = week && week.planned > 0 ? `${words.sessions(week.done, week.planned)} ` : '';
  return { title: words.title, body: `${count}${words.body}` };
}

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
  const key = `push:weekly-review:${athleteId}:${weekStart}`;
  if (!(await firstTime(key, WEEKLY_REVIEW_ALERT_TTL_SECONDS))) {
    return;
  }
  // Read on the week's Sunday: every day of it counts.
  const week = await loadWeekProgress(athleteId, addTrainingDays(weekStart, 6)).catch(() => null);
  const delivery = await sendWhenAwake(athleteId, {
    aps: {
      alert: weeklyReviewAlert(week, locale),
      sound: 'default',
      'thread-id': 'weekly-review',
      category: 'WEEKLY_REVIEW',
    },
    url: WEEKLY_REVIEW_PATH,
  });
  console.info('[push] weekly review', delivery);
  await releaseWhenUndelivered(delivery, [key]);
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
  day?: string,
) {
  const locale = sessionIds.length === 0 ? null : await wantedIn(athleteId, 'sessionDone');
  if (!locale) {
    return;
  }
  const today = day ?? (await athleteClock(athleteId)).dayId;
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
  const keys: string[] = [];
  for (const session of linked) {
    const key = `push:session-done:${session.id}`;
    if (
      recentDays.has(dayOf(session.date)) &&
      (await firstTime(key, SESSION_DONE_ALERT_TTL_SECONDS))
    ) {
      counted.push(session);
      keys.push(key);
    }
  }
  const [first] = counted;
  if (!first?.activityId) {
    return;
  }
  // The day's target reached by the same sync rides on this push rather than a second one.
  const target = await claimTargetStrain(athleteId, today);
  if (target) {
    keys.push(target.key);
  }
  const alert = sessionDoneAlert(
    counted.map((session) => ({
      plannedMin: session.durationMin,
      doneSec: session.activity?.duration ?? null,
    })),
    await nextPlannedSession(athleteId, today),
    today,
    {
      week: await loadWeekProgress(athleteId, today),
      target: target ? targetStrainLine(target.status, locale) : null,
    },
    locale,
  );
  // The one question owed for this session rides on the push, answerable from the
  // notification's buttons (ADR-153); without one, the push stays as it was.
  const checkIn = await postSessionCheckInFor(athleteId, first.activityId, locale);
  const delivery = await sendWhenAwake(athleteId, {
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
  await releaseWhenUndelivered(delivery, keys);
}

const DAY_REVISED_TITLE: Record<AthleteLocale, string> = {
  fr: '🔄 On allège la suite de ta journée',
  en: '🔄 Let’s lighten the rest of your day',
};

/**
 * The session left lightened after a run or a match beside the plan (ADR-227): said at once, since
 * it may start within the hour. Nothing is written until the athlete accepts it in the app.
 */
export async function notifyDayRevised(
  athleteId: string,
  proposal: { decisionId: string; why: string },
) {
  const locale = await wantedIn(athleteId, 'sessionDone');
  const key = `push:day-revised:${proposal.decisionId}`;
  // Held for the morning it would speak of a day already over.
  const isNight = isQuietMinute((await athleteClock(athleteId)).minute);
  if (!locale || isNight || !(await firstTime(key, SESSION_DONE_ALERT_TTL_SECONDS))) {
    return;
  }
  const delivery = await sendWhenAwake(athleteId, {
    aps: {
      alert: {
        title: DAY_REVISED_TITLE[locale],
        body: locale === 'en' ? englishCopy(proposal.why) : proposal.why,
      },
      sound: 'default',
      'thread-id': 'session-done',
    },
    url: '/today',
  });
  console.info('[push] day revised', delivery);
  await releaseWhenUndelivered(delivery, [key]);
}

const MORNING_CHECK_TITLE: Record<AthleteLocale, (zone: string) => string> = {
  fr: (zone) => `« ${zone} » ce matin`,
  en: (zone) => `“${zone}” this morning`,
};

/**
 * The next-morning check (ADR-181): after the morning verdict, the zone that hurt at 3/10 or more
 * yesterday is asked again, with the post-session buttons — a pain that settled overnight lets the
 * plan load it, one that rose protects it. Once a day per zone, only to an athlete who takes the
 * post-session questions. No emoji: it is about a pain.
 */
export async function notifyNextMorningCheck(athleteId: string) {
  const locale = await wantedIn(athleteId, 'sessionDone');
  if (!locale) {
    return;
  }
  const morning = await nextMorningCheckFor(athleteId, locale);
  const checkIn = morning?.checkIn;
  if (!morning || !checkIn || checkIn.kind !== 'pain') {
    return;
  }
  const { dayId } = await athleteClock(athleteId);
  const key = `push:morning-check:${checkIn.noteId}:${dayId}`;
  if (!(await firstTime(key, MORNING_CHECK_ALERT_TTL_SECONDS))) {
    return;
  }
  const delivery = await sendWhenAwake(athleteId, {
    aps: {
      alert: { title: MORNING_CHECK_TITLE[locale](checkIn.noteTitle), body: checkIn.question },
      sound: 'default',
      'thread-id': 'session-done',
      category: SESSION_CHECK_IN_CATEGORY.pain,
    },
    // A tap opens the morning sheet with what it needs; the buttons answer as after a session.
    url: MORNING_CHECK_PATH,
    checkIn,
    morningCheck: {
      noteId: checkIn.noteId,
      activityId: checkIn.activityId,
      zoneTitle: morning.zoneTitle,
      sessionName: morning.sessionName,
      eveningSeverity: morning.eveningSeverity,
    },
  });
  console.info('[push] morning check', delivery);
  await releaseWhenUndelivered(delivery, [key]);
}

/**
 * « Dommage pour hier » — yesterday's key sessions that nothing counted for, said once, with
 * « Ajuster le planning » one tap away (F1). Quiet about an optional session (F2), when the athlete
 * trained anyway (another sport, a session the plan did not pair) and about a recovery session,
 * which nothing needs to make up.
 */
export async function notifyMissedSessions(athleteId: string, trainingDayId?: string) {
  const locale = await wantedIn(athleteId, 'missedSession');
  if (!locale) {
    return;
  }
  const today = trainingDayId ?? (await athleteClock(athleteId)).dayId;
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
  const key = `push:missed-session:${athleteId}:${yesterday}`;
  if (!(await firstTime(key, MISSED_SESSION_ALERT_TTL_SECONDS))) {
    return;
  }
  const alert = missedSessionAlert(missed, locale);
  const delivery = await sendWhenAwake(athleteId, {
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
  await releaseWhenUndelivered(delivery, [key]);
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
  const keys: string[] = [];
  for (const provider of reconnectableSources(providers)) {
    const key = `push:reconnect:${athleteId}:${provider}`;
    if (await firstTime(key, RECONNECT_ALERT_TTL_SECONDS)) {
      fresh.push(provider);
      keys.push(key);
    }
  }
  if (fresh.length === 0) {
    return;
  }
  const delivery = await sendWhenAwake(athleteId, {
    aps: {
      alert: reconnectAlert(fresh, locale),
      sound: 'default',
      'thread-id': 'sync-alerts',
      category: 'SYNC_RECONNECT',
    },
    url: SOURCES_PATH,
  });
  console.info('[push] reconnect', fresh, delivery);
  await releaseWhenUndelivered(delivery, keys);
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
      body: `I’m no longer getting your data. Reconnect ${one ? 'it' : 'them'} so I can keep following you.`,
    };
  }
  return {
    title: `${names} ${one ? 's’est déconnecté' : 'se sont déconnectés'}`,
    body: `Je ne reçois plus tes données. Reconnecte-${one ? 'le' : 'les'} pour que je continue à te suivre.`,
  };
}

/**
 * Claims today's target-strain push when the strain first enters or passes the target band
 * (ADR-079), for an athlete who wants it: the band's status and the claimed key, else null.
 * Claimed only once the band is reached — a day still below would burn the slot.
 */
async function claimTargetStrain(athleteId: string, trainingDayId: string) {
  if (!(await wantedIn(athleteId, 'targetStrain'))) {
    return null;
  }
  const { loadV1DayScores } = await import('@sharpit/server/lib/presentation/v1/day-scores');
  const scores = await loadV1DayScores(athleteId, trainingDayId).catch((error) => {
    console.error('[push] target-strain scores', athleteId, error);
    return null;
  });
  const band = scores?.targetBand;
  if (!band || (band.status !== 'within' && band.status !== 'above')) {
    return null;
  }
  const key = `push:target-strain:${athleteId}:${trainingDayId}`;
  if (!(await firstTime(key, TARGET_STRAIN_ALERT_TTL_SECONDS))) {
    return null;
  }
  return { key, status: band.status, low: band.low, high: band.high };
}

const TARGET_STRAIN_WORDS: Record<
  AthleteLocale,
  { title: string; within: (range: string) => string; above: (range: string) => string }
> = {
  fr: {
    title: '🎯 Cible du jour atteinte',
    within: (range) =>
      `Ton effort est dans ta cible (${range}). Le reste de la journée peut rester calme.`,
    above: (range) => `Ton effort dépasse ta cible (${range}). Garde la soirée calme.`,
  },
  en: {
    title: '🎯 Today’s target reached',
    within: (range) =>
      `Your effort is within your target (${range}). The rest of the day can stay easy.`,
    above: (range) => `Your effort is past your target (${range}). Keep the evening easy.`,
  },
};

/** « Cible du jour atteinte » / « Ton effort est dans ta cible (10–14). … » */
export function targetStrainAlert(
  band: { status: 'within' | 'above'; low: number; high: number },
  locale: AthleteLocale = 'fr',
): { title: string; body: string } {
  const words = TARGET_STRAIN_WORDS[locale];
  const range = `${band.low}–${band.high}`;
  return { title: words.title, body: words[band.status](range) };
}

/**
 * « Cible du jour atteinte » when today’s strain first enters or exceeds the target band
 * (ADR-079), once per training day — unless « Séance dans la boîte » already said it.
 * Callers: athlete-state orchestrator after activity sync. Pref: notificationPrefs.targetStrain.
 */
export async function notifyTargetStrainReached(athleteId: string, day?: string) {
  const trainingDayId = day ?? (await athleteClock(athleteId)).dayId;
  const target = await claimTargetStrain(athleteId, trainingDayId);
  const locale = target ? await wantedIn(athleteId, 'targetStrain') : null;
  if (!target || !locale) {
    return;
  }
  const delivery = await sendWhenAwake(athleteId, {
    aps: {
      alert: targetStrainAlert(target, locale),
      sound: 'default',
      'thread-id': 'target-strain',
      category: 'TARGET_STRAIN',
    },
    url: '/today',
    trainingDayId,
  });
  console.info('[push] target strain', delivery);
  await releaseWhenUndelivered(delivery, [target.key]);
}

/** A proposal left unanswered is not said again for this long. */
const THRESHOLD_PROPOSAL_ALERT_TTL_SECONDS = 30 * 24 * 3600;

const THRESHOLD_PROPOSAL_WORDS: Record<
  AthleteLocale,
  { labels: Record<ThresholdChange['field'], string>; several: string; body: string }
> = {
  fr: {
    labels: {
      ftpW: 'FTP vélo',
      runThresholdPaceSecPerKm: 'Allure seuil',
      swimCssSecPer100m: 'Vitesse critique natation',
    },
    several: '📈 Seuils à mettre à jour',
    body: 'Tes dernières séances donnent un nouveau repère. À toi de l’accepter dans tes seuils.',
  },
  en: {
    labels: {
      ftpW: 'Bike FTP',
      runThresholdPaceSecPerKm: 'Threshold pace',
      swimCssSecPer100m: 'Critical swim speed',
    },
    several: '📈 Thresholds to update',
    body: 'Your latest sessions give a new reference. Yours to accept in your thresholds.',
  },
};

/**
 * The proposals worth a push: a faster or first value, and a lower FTP, which is only ever
 * proposed on a near-maximal effort (ADR-175). A slower pace read from comfortable runs waits
 * in the page: nothing shows the athlete lost it.
 */
export function announceableThresholdChanges(changes: readonly ThresholdChange[]) {
  return changes.filter((change) => change.direction !== 'down' || change.field === 'ftpW');
}

/** « FTP vélo : 170 W → 185 W » alone, « Seuils à mettre à jour » with each named when several. */
export function thresholdProposalAlert(
  changes: readonly ThresholdChange[],
  locale: AthleteLocale = 'fr',
): { title: string; body: string } {
  const words = THRESHOLD_PROPOSAL_WORDS[locale];
  const lines = changes.map((c) => `${words.labels[c.field]} : ${c.from} → ${c.to}`);
  return lines.length === 1
    ? { title: `📈 ${lines[0]}`, body: words.body }
    : { title: words.several, body: lines.join(' · ') };
}

/**
 * « FTP vélo : 170 W → 185 W » once a sync brought activities that change what the records
 * propose (ADR-176). Each reference once per direction a month: an unanswered proposal is not
 * repeated at every sync. Pref: notificationPrefs.thresholdProposal.
 */
export async function notifyThresholdProposal(athleteId: string) {
  const locale = await wantedIn(athleteId, 'thresholdProposal');
  if (!locale) {
    return;
  }
  const preview = await getThresholdApplyPreview(athleteId);
  const fresh: ThresholdChange[] = [];
  const keys: string[] = [];
  for (const change of announceableThresholdChanges(preview.changes)) {
    const key = `push:threshold:${athleteId}:${change.field}:${change.direction}`;
    if (await firstTime(key, THRESHOLD_PROPOSAL_ALERT_TTL_SECONDS)) {
      fresh.push(change);
      keys.push(key);
    }
  }
  if (fresh.length === 0) {
    return;
  }
  const delivery = await sendWhenAwake(athleteId, {
    aps: {
      alert: thresholdProposalAlert(fresh, locale),
      sound: 'default',
      'thread-id': 'threshold-proposal',
      category: 'THRESHOLD_PROPOSAL',
    },
    url: THRESHOLDS_PATH,
  });
  console.info('[push] threshold proposal', delivery);
  await releaseWhenUndelivered(delivery, keys);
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
