import { currentLocale, inAthleteLocale } from '@sharpit/server/lib/locale/locale-context';
import { postToCoachInbox } from '@sharpit/server/lib/coach/coach-inbox';
import { englishCopy } from '@sharpit/server/lib/locale/translate-copy';
import { sendPushToDevices } from '@sharpit/server/lib/push/athlete-push';
import { appOrigin } from '@sharpit/server/lib/app-origin';
import { mapWithConcurrency } from '@sharpit/server/lib/async/map-with-concurrency';
import { trainingDayIdNow } from '@sharpit/server/lib/athlete-state/freshness-service';
import { refreshAthleteState } from '@sharpit/server/lib/athlete-state/orchestrator';
import { getLatestAthleteSnapshot } from '@sharpit/server/infrastructure/athlete-state/snapshot-repository';
import { prisma } from '@sharpit/db/client';
import {
  resolveNotificationPrefs,
  wantsMorningVerdict,
} from '@sharpit/server/lib/notifications/notification-prefs';
import { minuteOfClock } from '@sharpit/server/lib/athlete-time-zone';
import { athleteClock, flushDeferredPushes } from '@sharpit/server/lib/push/quiet-hours';
import { notifyNextMorningCheck } from '@sharpit/server/lib/push/athlete-notifications';
import type { ApnsPayload } from '@sharpit/server/lib/push/apns';
import type { OverallVerdict } from '@sharpit/app/lib/today/dashboard/today-mapping';
import type { AthleteSnapshot } from '@sharpit/app/athlete-state/snapshot';
import {
  ensureMorningRecalibration,
  type MorningRecalibrationPresentation,
} from '@sharpit/server/lib/morning-recalibration/service';
import { coachDiscussHref } from '@sharpit/app/lib/coach/chat/discuss/coach-discuss-href';
import { loadV1DayScores, type V1DayScores } from '@sharpit/server/lib/presentation/v1/day-scores';
import {
  VERDICT_INSTRUCTION,
  VERDICT_TAG,
  type VerdictStateCode,
} from '@sharpit/server/lib/verdict/verdict-copy';

export type MorningPushPayload = {
  title: string;
  body: string;
  url: string;
  verdict: OverallVerdict | null;
  trainingDayId: string;
  /** The proposal waiting, answered from the notification itself (ADR-249). */
  decisionId: string | null;
};

export type MorningPushAthleteResult = {
  athleteId: string;
  sent: number;
  failed: number;
  deactivated: number;
  skippedReason?:
    | 'DEACTIVATED'
    | 'OPTED_OUT'
    | 'NO_DEVICE_TOKENS'
    | 'ALREADY_SENT_TODAY'
    | 'NO_SNAPSHOT'
    | 'BEFORE_MORNING_TIME';
  verdict?: OverallVerdict | null;
};

export type MorningPushSummary = {
  totalAthletes: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  deactivatedTokens: number;
  results: MorningPushAthleteResult[];
};

const DEFAULT_CONCURRENCY = 5;

/**
 * Builds the minimal, silenceable morning push notification payload (Moment 1 - Wake).
 * Deep-links into the coach morning-brief conversation (not only Today).
 *
 * Lock-screen privacy: title = fixed glossary tag, body = fixed state instruction
 * (or a waiting morning proposal). Never the card `explanation`, never health
 * score values (Réserve / Stress). `dayScores` is kept for call-site compat and ignored.
 */
export function buildMorningPushPayload(
  snapshot: AthleteSnapshot,
  origin = appOrigin('https://sharpit.app'),
  proposal: MorningRecalibrationPresentation | null = null,
  _dayScores: V1DayScores | null = null,
): MorningPushPayload {
  void _dayScores;
  const verdict = (snapshot.todaysDecision ??
    snapshot.decision?.overallVerdict ??
    null) as OverallVerdict | null;

  let title = MORNING_PUSH_TITLE;
  let instruction: string | null = null;
  if (verdict && verdict in VERDICT_TAG) {
    // « · » keeps the pieces apart, so the English copy translates each one.
    title = `${MORNING_PUSH_TITLE} · ${VERDICT_TAG[verdict as VerdictStateCode]}`;
    instruction = VERDICT_INSTRUCTION[verdict as VerdictStateCode];
  }

  // Proposal while it waits, else fixed instruction (never explanation / scores /
  // durations / HRV). Lock-screen body must stay free of digits and health values.
  const rawBody =
    morningProposalLine(proposal) ||
    instruction ||
    snapshot.insufficientDataMessage ||
    MORNING_READING_WAITING;

  // Cap length cleanly for lock screen presentation
  const body = rawBody.length > 140 ? `${rawBody.slice(0, 137).trim()}…` : rawBody;
  const base = origin.replace(/\/+$/, '');
  const coachPath = coachDiscussHref({
    kind: 'morning-brief',
    trainingDayId: snapshot.trainingDayId,
  });
  const url = `${base}${coachPath}`;

  return {
    title,
    body,
    url,
    verdict,
    trainingDayId: snapshot.trainingDayId,
    decisionId: proposal?.status === 'PRESENTED' ? proposal.decisionId : null,
  };
}

const MORNING_PUSH_TITLE = 'Verdict du jour';
const MORNING_READING_WAITING = 'Ta lecture du jour est prête. Touche pour la voir.';

/**
 * Fixed lock-screen body while a morning proposal waits.
 * Never includes changeSummary, durations, scores, HR/HRV, or direction wording.
 */
export const MORNING_PROPOSAL_PUSH_BODY =
  'J’ai une proposition pour ta séance du jour. Dis-moi si elle te va.';

/** Before 5 a.m. a night still being written could pass for a whole one. */
const EARLIEST_MORNING_MINUTE = 5 * 60;

/**
 * The minute of the athlete's day the verdict may go out from: the time they chose
 * (Paramètres → Notifications), else 5 a.m.
 */
export function morningSendMinute(notificationPrefs: unknown): number {
  return (
    minuteOfClock(resolveNotificationPrefs(notificationPrefs).morningTime) ??
    EARLIEST_MORNING_MINUTE
  );
}

export function morningProposalLine(
  proposal: MorningRecalibrationPresentation | null,
): string | null {
  if (!proposal || proposal.status !== 'PRESENTED') {
    return null;
  }
  return MORNING_PROPOSAL_PUSH_BODY;
}

const MORNING_PROPOSAL_INBOX = {
  fr: {
    text: "Je te propose un ajustement pour ta séance du jour. Accepte-le, garde ton plan, ou parle-m'en ici.",
    action: 'Voir la proposition',
  },
  en: {
    text: "I'm suggesting an adjustment to today's session. Accept it, keep your plan, or talk it over with me here.",
    action: 'See the proposal',
  },
} as const;

/** The morning proposal as the coach's inbox keeps it: the day's verdict, then the offer. */
export function morningProposalInboxEntry(verdictTitle: string, dayId: string) {
  const locale = currentLocale();
  const words = MORNING_PROPOSAL_INBOX[locale];
  // The verdict's tag is French copy; the inbox keeps the athlete's language.
  const title = locale === 'en' ? englishCopy(verdictTitle) : verdictTitle;
  return {
    kind: 'morning' as const,
    key: `morning:${dayId}`,
    text: `${title}. ${words.text}`,
    action: { label: words.action, url: '/today' },
  };
}

export function toApnsPayload(morning: MorningPushPayload): ApnsPayload {
  return {
    aps: {
      alert: {
        title: morning.title,
        body: morning.body,
      },
      sound: 'default',
      'thread-id': 'morning-verdict',
      category: morning.decisionId ? 'MORNING_PROPOSAL' : 'MORNING_VERDICT',
    },
    url: morning.url,
    trainingDayId: morning.trainingDayId,
    verdict: morning.verdict,
    openCoachBrief: true,
    ...(morning.decisionId ? { decisionId: morning.decisionId } : {}),
  };
}

type MorningPushSkipReason = NonNullable<MorningPushAthleteResult['skippedReason']>;

/**
 * Why this athlete gets no morning push today, if they don't. `force` (the test push)
 * is the athlete asking for one: it overrides the opt-out and the once-a-day rule.
 */
function morningPushSkipReason(
  athlete: {
    deletedAt: Date | null;
    lastMorningPushDate: string | null;
    notificationPrefs: unknown;
    deviceTokens: unknown[];
  } | null,
  dayId: string,
  force: boolean,
  localMinute: number,
): MorningPushSkipReason | undefined {
  if (!athlete || athlete.deletedAt) {
    return 'DEACTIVATED';
  }
  // Paramètres → Notifications.
  if (!force && !wantsMorningVerdict(athlete.notificationPrefs)) {
    return 'OPTED_OUT';
  }
  if (!force && athlete.lastMorningPushDate === dayId) {
    return 'ALREADY_SENT_TODAY';
  }
  if (!force && localMinute < morningSendMinute(athlete.notificationPrefs)) {
    return 'BEFORE_MORNING_TIME';
  }
  return athlete.deviceTokens.length === 0 ? 'NO_DEVICE_TOKENS' : undefined;
}

/**
 * Claims today's morning-push slot so `after()` and the cron cannot both send.
 * Returns false when another caller already claimed (or finished) this day.
 * `force` (test push) skips the claim — the athlete asked for another one.
 */
async function claimMorningPushDay(
  athleteId: string,
  dayId: string,
  force: boolean,
): Promise<boolean> {
  if (force) {
    return true;
  }
  const claimed = await prisma.athleteProfile.updateMany({
    where: {
      id: athleteId,
      deletedAt: null,
      NOT: { lastMorningPushDate: dayId },
    },
    data: { lastMorningPushDate: dayId },
  });
  return claimed.count === 1;
}

/** Releases a claim after a total send failure so the late cron can retry. */
async function releaseMorningPushDayClaim(athleteId: string, dayId: string): Promise<void> {
  try {
    await prisma.athleteProfile.updateMany({
      where: { id: athleteId, lastMorningPushDate: dayId },
      data: { lastMorningPushDate: null },
    });
  } catch (error) {
    console.error('[morning-push] release claim', athleteId, dayId, error);
  }
}

/**
 * Sends the morning push notification to all active devices of an athlete.
 * By default, idempotent per day (skips if already sent today, unless force=true).
 */
export async function sendMorningPushForAthlete(
  athleteId: string,
  options?: {
    force?: boolean;
    trainingDayId?: string;
    origin?: string;
  },
): Promise<MorningPushAthleteResult> {
  const force = options?.force ?? false;
  const clock = await athleteClock(athleteId);
  const dayId = options?.trainingDayId ?? clock.dayId;

  const athlete = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: {
      id: true,
      deletedAt: true,
      lastMorningPushDate: true,
      notificationPrefs: true,
      deviceTokens: {
        where: { enabled: true },
        select: { id: true, token: true, bundleId: true, environment: true },
      },
    },
  });

  const skippedReason = morningPushSkipReason(athlete, dayId, force, clock.minute);
  if (skippedReason || !athlete) {
    return { athleteId, sent: 0, failed: 0, deactivated: 0, skippedReason };
  }

  // Claim before building/sending so a concurrent after()+cron cannot both deliver.
  if (!(await claimMorningPushDay(athleteId, dayId, force))) {
    return {
      athleteId,
      sent: 0,
      failed: 0,
      deactivated: 0,
      skippedReason: 'ALREADY_SENT_TODAY',
    };
  }

  // Read or compute today's snapshot
  let snapshot = await getLatestAthleteSnapshot({ athleteId, trainingDayId: dayId });
  if (!snapshot) {
    try {
      const refreshed = await refreshAthleteState(athleteId, {
        trainingDayId: dayId,
        source: 'cron',
        skipSync: true,
      });
      snapshot = refreshed.athleteSnapshot;
    } catch (error) {
      console.error('[morning-push] snapshot refresh', athleteId, error);
    }
  }

  if (!snapshot) {
    if (!force) {
      await releaseMorningPushDayClaim(athleteId, dayId);
    }
    return {
      athleteId,
      sent: 0,
      failed: 0,
      deactivated: 0,
      skippedReason: 'NO_SNAPSHOT',
    };
  }

  const proposal = await ensureMorningRecalibration(athleteId, dayId, { athleteSnapshot: snapshot })
    .then((result) => result.presentation)
    .catch((error) => {
      console.error('[morning-push] proposal', athleteId, error);
      return null;
    });
  const dayScores = await loadV1DayScores(athleteId, dayId).catch((error) => {
    console.error('[morning-push] day scores', athleteId, error);
    return null;
  });
  const morningPayload = buildMorningPushPayload(snapshot, options?.origin, proposal, dayScores);
  const apnsPayload = toApnsPayload(morningPayload);

  const { sent, failed, deactivated } = await sendPushToDevices(athlete.deviceTokens, apnsPayload);
  // A proposal waiting is kept in the coach's inbox, where it can be talked over (ADR-155).
  if (!force && proposal?.status === 'PRESENTED') {
    await postToCoachInbox(athleteId, morningProposalInboxEntry(morningPayload.title, dayId));
  }

  if (sent === 0 && !force) {
    // Nothing reached a device — free the day so the late cron can try again.
    await releaseMorningPushDayClaim(athleteId, dayId);
  } else if (sent > 0 && !force) {
    // The morning is the next slot for what quiet hours held overnight.
    await flushDeferredPushes(athleteId);
    // Then the zone that hurt yesterday, asked again now that the night has passed (ADR-181).
    await notifyNextMorningCheck(athleteId).catch((error) =>
      console.error('[morning-push] morning check', athleteId, error),
    );
  } else if (sent > 0 && force) {
    // Test pushes still stamp the day so the real morning slot stays quiet after a manual send.
    try {
      await prisma.athleteProfile.update({
        where: { id: athleteId },
        data: { lastMorningPushDate: dayId },
      });
    } catch (error) {
      console.error('[morning-push] stamp lastMorningPushDate', athleteId, dayId, error);
    }
  }

  return {
    athleteId,
    sent,
    failed,
    deactivated,
    verdict: morningPayload.verdict,
  };
}

/**
 * Last night reached the server — a sync, an Apple Health upload: today's morning push goes out
 * now, once a day (`sendMorningPushForAthlete` skips a day already sent) and not before the
 * athlete's chosen time or 5 a.m. on their clock. Nothing for a day back-filled later, or before
 * the night's sleep is in.
 */
export async function sendMorningPushOnceNightIsRead(
  athleteId: string,
  day?: string,
): Promise<MorningPushAthleteResult | null> {
  const { dayId: today } = await athleteClock(athleteId);
  const trainingDayId = day ?? today;
  if (trainingDayId !== today) {
    return null;
  }
  const night = await prisma.dailyHealth.findUnique({
    where: { athleteId_date: { athleteId, date: new Date(`${trainingDayId}T00:00:00.000Z`) } },
    select: { sleepMinutes: true },
  });
  if (!night?.sleepMinutes) {
    return null;
  }
  return sendMorningPushForAthlete(athleteId, { trainingDayId });
}

/**
 * Sends the morning verdict notification to all eligible athletes.
 * The late fallback (cron): athletes whose night never reached the server still get the day's
 * verdict; the others had it as soon as their night was read (`sendMorningPushOnceNightIsRead`).
 */
export async function sendMorningVerdictPushes(options?: {
  trainingDayId?: string;
  origin?: string;
  concurrency?: number;
}): Promise<MorningPushSummary> {
  const dayId = options?.trainingDayId ?? trainingDayIdNow();

  // Find all active athletes who have at least one enabled device token
  // and haven't yet received today's morning push.
  const athletes = await prisma.athleteProfile.findMany({
    where: {
      deletedAt: null,
      NOT: { lastMorningPushDate: dayId },
      deviceTokens: {
        some: { enabled: true },
      },
    },
    select: { id: true },
  });

  const concurrency = options?.concurrency ?? DEFAULT_CONCURRENCY;

  // Each athlete's own day: the cron's day only finds who may still be owed one.
  const results = await mapWithConcurrency(athletes, concurrency, (athlete) =>
    inAthleteLocale(athlete.id, () =>
      sendMorningPushForAthlete(athlete.id, {
        trainingDayId: options?.trainingDayId,
        origin: options?.origin,
      }),
    ),
  );

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let deactivatedTokens = 0;

  for (const res of results) {
    if (res.skippedReason) {
      skippedCount += 1;
    } else {
      if (res.sent > 0) {
        sentCount += 1;
      }
      if (res.failed > 0 && res.sent === 0) {
        failedCount += 1;
      }
    }
    deactivatedTokens += res.deactivated;
  }

  return {
    totalAthletes: athletes.length,
    sentCount,
    skippedCount,
    failedCount,
    deactivatedTokens,
    results,
  };
}
