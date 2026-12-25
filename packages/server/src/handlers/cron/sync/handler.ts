import { runDueCoachCheckIns } from '@sharpit/server/lib/coach/check-ins/check-ins';
import { inAthleteLocale } from '@sharpit/server/lib/locale/locale-context';
import {
  notifyMissedSessions,
  notifySessionsDone,
  notifySourcesToReconnect,
  notifyThresholdProposal,
  wakeAppForWidgets,
} from '@sharpit/server/lib/push/athlete-notifications';
import { after, NextResponse } from 'next/server';
import { addTrainingDays } from '@sharpit/core/training/training-day';
import {
  analyzeAwaitingPlannedSessions,
  autoLinkActivitiesOfDay,
} from '@sharpit/server/lib/planned-session/linking/session-linking';
import { sendMorningPushOnceNightIsRead } from '@sharpit/server/lib/push/morning-push';
import { athleteClock, flushDeferredPushes } from '@sharpit/server/lib/push/quiet-hours';
import { prisma } from '@sharpit/db/client';
import { reviseDay } from '@sharpit/server/lib/athlete-state/orchestrator';
import { mapWithConcurrency } from '@sharpit/server/lib/async/map-with-concurrency';
import { verifyCronSecret } from '@sharpit/server/lib/cron/verify-cron-secret';
import { replayGarminPushInbox } from '@sharpit/server/lib/integrations/garmin/garmin-push';
import { DecryptCircuitBreaker } from '@sharpit/server/lib/cron/decrypt-circuit-breaker';
import {
  summarizeCronSyncResults,
  type CronAthleteSyncResult,
} from '@sharpit/server/lib/cron/sync-summary';
import { canRunHealthDerivedAthleteRefresh } from '@sharpit/app/lib/privacy/consent-withdraw-ux';
import {
  cronSyncAthleteFilter,
  shouldRefreshAthleteStateAfterCronSync,
} from '@sharpit/server/lib/cron/cron-state-refresh-gate';
import { hasEvidenceWrittenSince } from '@sharpit/server/infrastructure/athlete-state/evidence-watermark-repository';
import { getLatestAthleteSnapshot } from '@sharpit/server/infrastructure/athlete-state/snapshot-repository';
import { trainingDayIdNow } from '@sharpit/server/lib/athlete-state/freshness-service';
import {
  backfillStreamsIfNeeded,
  emptyAthleteResult,
  generateWeeklyReviewIfSunday,
  loadAthleteSyncContext,
  refreshAthleteBriefing,
  syncConnectedProviders,
  type AthleteSyncResult,
} from '@sharpit/server/lib/sync/athlete-provider-sync';

/** « Dommage pour hier » waits for late morning on the athlete's clock. */
export const MISSED_SESSION_LOCAL_MINUTE = 11 * 60;

/** Bounded concurrency across athletes — each provider call is already rate-limit-aware per account. */
const ATHLETE_CONCURRENCY = 3;

async function athleteStateNeedsRefresh(
  athleteId: string,
  syncStartedAt: Date,
  result: AthleteSyncResult,
): Promise<boolean> {
  const [evidenceWrittenDuringSync, todaySnapshot] = await Promise.all([
    hasEvidenceWrittenSince(athleteId, syncStartedAt),
    getLatestAthleteSnapshot({ athleteId, trainingDayId: trainingDayIdNow() }),
  ]);
  return shouldRefreshAthleteStateAfterCronSync({
    evidenceWrittenDuringSync,
    backfilledStreamCount: result.backfilledActivityIds.length,
    hasSnapshotForTrainingDay: todaySnapshot !== null,
  });
}

/**
 * The scheduled sync imports activities without pairing them with the plan — the app paired
 * them only once opened. Pairs today's and yesterday's now, so the day is computed with the
 * session done and the athlete hears « Séance dans la boîte » without opening the app.
 */
async function countRecentSessions(athleteId: string, today: string): Promise<void> {
  try {
    const linked = await Promise.all(
      [addTrainingDays(today, -1), today].map((day) =>
        autoLinkActivitiesOfDay(athleteId, new Date(`${day}T12:00:00`)),
      ),
    );
    const sessionIds = linked.flat();
    // The sessions just linked and any reading still owed from an earlier failure.
    after(() =>
      analyzeAwaitingPlannedSessions(athleteId).catch((error) =>
        console.error('[cron/sync] analyze awaiting', athleteId, error),
      ),
    );
    // What only this sync brings, Strava's rides among them, changes the day too (ADR-227).
    await reviseDay(athleteId, today).catch((error) =>
      console.error('[cron/sync] revise day', athleteId, error),
    );
    if (sessionIds.length === 0) {
      return;
    }
    await notifySessionsDone(athleteId, sessionIds, today);
  } catch (error) {
    console.error('[cron/sync] count sessions', athleteId, error);
  }
}

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

async function syncOneAthlete(
  athleteId: string,
  breaker: DecryptCircuitBreaker,
): Promise<CronAthleteSyncResult> {
  const result = emptyAthleteResult(athleteId);

  if (breaker.isTripped()) {
    result.skippedByCircuitBreaker = true;
    return result;
  }

  const { accounts, hasHealthConsent, hasAiConsent } = await loadAthleteSyncContext(athleteId);

  const syncStartedAt = new Date();
  const clock = await athleteClock(athleteId, syncStartedAt);
  // What quiet hours held overnight goes out with the first sync after them.
  await flushDeferredPushes(athleteId, syncStartedAt);
  await syncConnectedProviders(athleteId, accounts, result, { hasHealthConsent });
  breaker.recordAthleteProcessed({ authenticityFailure: result.decryptAuthenticity });
  // The in-app sync shows what to reconnect; only the scheduled one, unseen, needs a push.
  await notifySourcesToReconnect(athleteId, result.needsReconnect).catch((error) =>
    console.error('[cron/sync] reconnect push', athleteId, error),
  );

  if (breaker.isTripped()) {
    // Stop further credential-mutating / heavy work for this athlete once tripped mid-flight.
    return result;
  }

  await countRecentSessions(athleteId, clock.dayId);
  // Late morning on the athlete's clock, once yesterday's late sessions had every chance to
  // arrive and away from the morning verdict: « Dommage pour hier », at most once a day.
  if (clock.minute >= MISSED_SESSION_LOCAL_MINUTE) {
    await notifyMissedSessions(athleteId, clock.dayId).catch((error) =>
      console.error('[cron/sync] missed session push', athleteId, error),
    );
  }
  await backfillStreamsIfNeeded(athleteId, accounts, result);
  // The records moved with what this run brought: a new threshold proposal is said (ADR-176).
  if (result.importedTypes.length > 0 || result.backfilledActivityIds.length > 0) {
    await notifyThresholdProposal(athleteId).catch((error) =>
      console.error('[cron/sync] threshold proposal push', athleteId, error),
    );
  }
  // Art. 9: without health consent, skip Twin/briefing refresh — skipSync still
  // re-reads stored dailyHealth/HRV and would recreate purged evidence.
  if (canRunHealthDerivedAthleteRefresh(hasHealthConsent)) {
    if (await athleteStateNeedsRefresh(athleteId, syncStartedAt, result)) {
      await refreshAthleteBriefing(athleteId, result);
    } else {
      result.briefingSkippedNoChange = true;
    }
  }
  // The day was recomputed: the app's widgets show it without the athlete opening the app.
  if (result.briefing) {
    await wakeAppForWidgets(athleteId);
  }
  // The night came in with this sync: the morning push goes out now, once a day.
  if (canRunHealthDerivedAthleteRefresh(hasHealthConsent)) {
    await sendMorningPushOnceNightIsRead(athleteId).catch((error) =>
      console.error('[cron/sync] morning push', athleteId, error),
    );
  }
  // Weekly review loads getHealthEntries — require health consent as well as AI.
  if (hasAiConsent && canRunHealthDerivedAthleteRefresh(hasHealthConsent)) {
    await generateWeeklyReviewIfSunday(athleteId, result, syncStartedAt, clock.timeZone);
  }
  // The athlete's own check-ins (ADR-164), on the day just recomputed: the morning and midday
  // syncs; they read health data, so they need both consents.
  if (hasAiConsent && canRunHealthDerivedAthleteRefresh(hasHealthConsent)) {
    await runDueCoachCheckIns(athleteId, clock);
  }

  return result;
}

/** Synchro planifiée (Vercel Cron) : providers connectés, pour chaque athlète. */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return unauthorized();
  }

  // Deferred: continue-token / cursor pagination across cron invocations when the
  // athlete count outgrows one Vercel run. Bounded concurrency below is the current
  // backstop; adding a page token needs a durable cursor store — out of scope here.
  const athletes = await prisma.athleteProfile.findMany({
    where: cronSyncAthleteFilter(),
    select: { id: true },
  });
  const breaker = new DecryptCircuitBreaker();
  // Garmin pushes instead of being pulled: replay any push a crash or timeout left behind.
  const garminReplayed = await replayGarminPushInbox().catch(() => 0);

  const results = await mapWithConcurrency(athletes, ATHLETE_CONCURRENCY, (athlete) =>
    inAthleteLocale(athlete.id, () => syncOneAthlete(athlete.id, breaker)),
  );

  if (breaker.isTripped()) {
    console.error(`[cron/sync] ${breaker.tripReason()}`);
  }

  const summary = summarizeCronSyncResults(results, {
    circuitBreakerTripped: breaker.isTripped(),
    circuitBreakerReason: breaker.isTripped() ? breaker.tripReason() : null,
    authenticityFailureCount: breaker.authenticityFailureCount,
  });

  return NextResponse.json(
    { ...summary, garminReplayed },
    {
      status: summary.circuitBreakerTripped ? 503 : 200,
    },
  );
}
