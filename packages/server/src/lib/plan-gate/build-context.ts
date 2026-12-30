import { loadStrengthBestKg } from '@sharpit/server/lib/strength/exercise-history';
import { addDays, differenceInCalendarDays, min as minDate, max as maxDate } from 'date-fns';
import { prisma } from '@sharpit/db/client';
import { getActivityStatusStoreDb } from '@sharpit/server/lib/health/activity-status-service';
import { getActivityStatusDaysDb } from '@sharpit/server/lib/health/activity-status-days';
import { todayIsoDate } from '@sharpit/app/lib/health/activity-status';
import { shiftDay, TRANSITION_LOOKBACK_DAYS } from '@sharpit/app/lib/plan-gate/transition';
import { transitionsOf } from '@sharpit/server/lib/plan-gate/transitions';
import { listRestrictionsOverlapping } from '@sharpit/server/lib/travel-context/service';
import { isSet } from '@sharpit/shared/value';
import { getOrBuildAthleteSnapshot } from '@sharpit/server/lib/athlete-state/snapshot-service';
import { getLatestAthleteSnapshot } from '@sharpit/server/infrastructure/athlete-state/snapshot-repository';
import {
  getAthleteProfile,
  getGoalById,
  getGoals,
  getActiveTrainingPlan,
  getPlannedSessions,
  getTrainingZoneNotes,
} from '@sharpit/server/lib/queries';
import {
  googleCalendarGateFromPrefs,
  shouldLoadCalendarBusyBlocks,
} from '@sharpit/server/lib/cron/provider-sync-gates';
import { isOAuthAccountConnected } from '@sharpit/server/lib/integrations/shared/connection-status';
import { getGoogleAccount } from '@sharpit/server/lib/integrations/google/google-sync';
import { CALENDAR_BUDGET_MS, upcomingBusyWithin } from '@sharpit/server/lib/plan-gate/busy-cache';
import { loadResolvedSourcePrefs } from '@sharpit/server/lib/integrations/source-prefs-store';
import { loadDailyTrainingStressEntries } from '@sharpit/server/lib/training/pmc/pmc-server';
import type { AthleteSnapshot } from '@sharpit/app/athlete-state/snapshot';
import { normalizeAthletePracticedSports } from '@sharpit/app/lib/practiced-sports';
import type { GateContext, GateProposal } from '@sharpit/app/lib/plan-gate/types';
import {
  healthAdviceOf,
  healthGroundsOweClearance,
  healthLimitsOf,
} from '@sharpit/app/lib/health-grounds/catalog';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { getHealthCheckins, getHealthGrounds } from '@sharpit/server/lib/queries/health-grounds';
import { healthHoldOf } from '@sharpit/app/lib/health-grounds/check-in';
import { frenchPublicHolidaysBetween } from '@sharpit/app/lib/date/french-public-holidays';
import { createSourceTimer } from '@sharpit/server/lib/coach/context/source-timer';
import { GATE_LOAD_LOOKBACK_DAYS } from '@sharpit/server/lib/plan-gate/week-key';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';

const WINDOW_PADDING_DAYS = 7; // for recovery-spacing / duplicate checks near the proposal window edges

function hasThresholds(
  profile: {
    ftpW: number | null;
    lthr: number | null;
    maxHr: number | null;
    runThresholdPaceSecPerKm: number | null;
  } | null,
): boolean {
  if (!profile) {
    return false;
  }
  return (
    isSet(profile.ftpW) ||
    isSet(profile.lthr) ||
    isSet(profile.maxHr) ||
    isSet(profile.runThresholdPaceSecPerKm)
  );
}

/**
 * The ONLY place in the plan-gate module that touches Prisma or the Snapshot service.
 * Builds a fully-resolved, deterministic GateContext — evaluate-plan.ts never fetches
 * anything itself.
 *
 * Also returns the raw `snapshot` used to build the context, so callers that need the
 * full AthleteSnapshot (e.g. Decision Memory's frozen snapshotContext) don't have to
 * fetch it a second time.
 */
function gateWindowBounds(
  proposals: readonly GateProposal[],
  now: Date,
  planWindow?: GateContext['planWindow'],
) {
  // A week still to be built has no proposals yet: its window is the days it will cover.
  const proposalDates =
    proposals.length === 0 && planWindow
      ? [planWindow.start, addDays(planWindow.start, planWindow.days - 1)]
      : proposals.map((p) => new Date(`${p.date}T00:00:00`));
  const hasProposalDates = proposalDates.length > 0;
  const windowStart = hasProposalDates
    ? addDays(minDate(proposalDates), -WINDOW_PADDING_DAYS)
    : addDays(now, -WINDOW_PADDING_DAYS);
  const windowEnd = hasProposalDates
    ? addDays(maxDate(proposalDates), WINDOW_PADDING_DAYS)
    : addDays(now, WINDOW_PADDING_DAYS);
  return { proposalDates, windowStart, windowEnd };
}

function mapGateExistingSessions(
  sessions: Awaited<ReturnType<typeof getPlannedSessions>>,
): GateContext['existingSessions'] {
  return sessions.map((s) => ({
    id: s.id,
    date: new Date(s.date),
    type: s.type,
    intensity: s.intensity,
    completed: s.completed,
    load: s.load,
    durationMin: s.durationMin,
  }));
}

function buildGateContextPayload(input: {
  trainingDayId: string;
  snapshot: AthleteSnapshot;
  dailyTrainingStress: GateContext['dailyTrainingStress'];
  existingSessionsRaw: Awaited<ReturnType<typeof getPlannedSessions>>;
  goal: Awaited<ReturnType<typeof getGoalById>>;
  trainingPlan: Awaited<ReturnType<typeof getActiveTrainingPlan>>;
  busyBlocks: GateContext['busyBlocks'];
  athleteProfile: Awaited<ReturnType<typeof getAthleteProfile>>;
  now: Date;
}): GateContext {
  const {
    trainingDayId,
    snapshot,
    dailyTrainingStress,
    existingSessionsRaw,
    goal,
    trainingPlan,
    busyBlocks,
    athleteProfile,
    now,
  } = input;

  return {
    trainingDayId,
    decision: snapshot.decision,
    physicalHealth: snapshot.physicalHealth,
    fatigueTrainingCapacity: snapshot.fatigue?.trainingCapacity ?? null,
    dailyTrainingStress,
    existingSessions: mapGateExistingSessions(existingSessionsRaw),
    goal: goal ? { horizon: goal.horizon, targetDate: goal.targetDate } : null,
    planWeeks: trainingPlan
      ? trainingPlan.weeks.map((w) => ({
          weekStart: w.weekStart,
          phase: w.phase,
          targetLoad: w.targetLoad,
          isDeload: w.isDeload,
        }))
      : [],
    busyBlocks,
    athleteProfile: { hasThresholds: hasThresholds(athleteProfile) },
    practicedSports: normalizeAthletePracticedSports(athleteProfile?.practicedSports ?? null)
      .sports,
    now,
  };
}

/** The day before a training day id, as an id. */
function dayBefore(trainingDayId: string): string {
  return addDays(new Date(`${trainingDayId}T12:00:00.000Z`), -1)
    .toISOString()
    .slice(0, 10);
}

/**
 * A day's reading as it is stored, built only when there is none. The Gate reads the decision,
 * the conditions and the fatigue; a stored reading is otherwise rebuilt for its phase narrative,
 * which follows the clock and cost a generation two seconds for words it never reads (ADR-209).
 */
async function storedOrBuiltSnapshot(
  athleteId: string,
  trainingDayId: string,
): Promise<AthleteSnapshot> {
  const stored = await getLatestAthleteSnapshot({ athleteId, trainingDayId }).catch(() => null);
  return stored ?? getOrBuildAthleteSnapshot(athleteId, trainingDayId);
}

/** Today's reading, or yesterday's when today's is low on confidence and yesterday's is not. */
export async function restedSnapshot(
  athleteId: string,
  trainingDayId: string,
): Promise<AthleteSnapshot> {
  // Yesterday is read beside today, and only as stored: a past day is not rebuilt.
  const [today, yesterday] = await Promise.all([
    storedOrBuiltSnapshot(athleteId, trainingDayId),
    getLatestAthleteSnapshot({ athleteId, trainingDayId: dayBefore(trainingDayId) }).catch(
      () => null,
    ),
  ]);
  if (today.decision?.confidenceTier !== 'LOW') {
    return today;
  }
  return yesterday?.decision && yesterday.decision.confidenceTier !== 'LOW' ? yesterday : today;
}

export async function buildGateContext(params: {
  athleteId: string;
  trainingDayId: string;
  proposals: readonly GateProposal[];
  goalId?: string | null;
  now?: Date;
  planWindow?: GateContext['planWindow'];
  /** What the athlete ruled out in the request itself (« week-end libre »). */
  asked?: NonNullable<GateContext['restrictions']>;
  /**
   * A week ahead reads the athlete's last confident day: before the night syncs, today's reading
   * is low on confidence for want of a night, and it withheld every hard session (ADR-202).
   */
  restedReading?: boolean;
  /** Names how long each read took, for the generation's timing log. */
  timer?: ReturnType<typeof createSourceTimer>;
}): Promise<{ context: GateContext; snapshot: AthleteSnapshot }> {
  const {
    athleteId,
    trainingDayId,
    proposals,
    goalId,
    now = new Date(),
    planWindow,
    asked = [],
  } = params;
  const { proposalDates, windowStart, windowEnd } = gateWindowBounds(proposals, now, planWindow);
  const today = todayIsoDate(now);
  const time = <T>(name: string, work: Promise<T>): Promise<T> =>
    params.timer ? params.timer.time(name, work) : work;

  // The calendar waits only on its two settings, and strength bests on nothing: both run beside
  // the other reads instead of after them (ADR-206: 221 ms of a 437 ms reading were serial).
  const googleAccountRead = time('googleAccount', getGoogleAccount(athleteId));
  const sourcePrefsRead = time('sourcePrefs', loadResolvedSourcePrefs(athleteId));
  const busyRead = Promise.all([googleAccountRead, sourcePrefsRead]).then(([account, prefs]) => {
    const loadBusy = shouldLoadCalendarBusyBlocks({
      googleOAuthConnected: isOAuthAccountConnected(account),
      calendarEnabled: googleCalendarGateFromPrefs(prefs).calendarEnabled,
    });
    // null = no calendar connected (skip the rule); [] = connected with nothing busy.
    return loadBusy
      ? // Counted from now: a week that starts later is read to its own end.
        time(
          'busyBlocks',
          upcomingBusyWithin(
            athleteId,
            Math.max(1, differenceInCalendarDays(maxDate([now, ...proposalDates]), now) + 1),
            // A week being built waits little on the calendar; a single check waits for it.
            params.restedReading ? CALENDAR_BUDGET_MS : null,
          ),
        ).catch(() => [])
      : null;
  });
  const wantsStrengthBest =
    proposals.length === 0 || proposals.some((proposal) => proposal.type === 'STRENGTH');
  const strengthBestRead = wantsStrengthBest
    ? time('strengthBest', loadStrengthBestKg(athleteId))
    : Promise.resolve(undefined);

  const [
    snapshot,
    dailyTrainingStress,
    existingSessionsRaw,
    goal,
    trainingPlan,
    athleteProfile,
    trainingZones,
    healthGrounds,
    healthCheckins,
    restrictions,
    activityStatus,
    livedStatus,
    goals,
    busyBlocks,
    strengthBestKg,
  ] = await Promise.all([
    time(
      'snapshot',
      params.restedReading
        ? restedSnapshot(athleteId, trainingDayId)
        : getOrBuildAthleteSnapshot(athleteId, trainingDayId),
    ),
    time(
      'dailyStress',
      loadDailyTrainingStressEntries(athleteId, {
        refDate: now,
        since: addDays(windowStart, -GATE_LOAD_LOOKBACK_DAYS),
      }),
    ),
    time('plannedSessions', getPlannedSessions(athleteId, { from: windowStart, to: windowEnd })),
    time('goal', goalId ? getGoalById(athleteId, goalId) : Promise.resolve(null)),
    time('trainingPlan', getActiveTrainingPlan(athleteId)),
    time('profile', getAthleteProfile(athleteId)),
    time('zones', getTrainingZoneNotes(athleteId, now)),
    time('healthGrounds', getHealthGrounds(athleteId)),
    time('healthCheckins', getHealthCheckins(athleteId)),
    time('restrictions', listRestrictionsOverlapping(prisma, athleteId, windowStart, windowEnd)),
    time('activityStatus', getActivityStatusStoreDb(prisma, athleteId)),
    time(
      'livedStatus',
      getActivityStatusDaysDb(prisma, athleteId, shiftDay(today, -TRANSITION_LOOKBACK_DAYS), today),
    ),
    time('goals', getGoals(athleteId)),
    busyRead,
    strengthBestRead,
  ]);

  const payload = buildGateContextPayload({
    trainingDayId,
    snapshot,
    dailyTrainingStress,
    existingSessionsRaw,
    goal,
    trainingPlan,
    busyBlocks,
    athleteProfile,
    now,
  });
  const availability = normalizeTrainingAvailability(athleteProfile?.trainingAvailability ?? null);
  const healthHold = healthHoldOf(healthGrounds, healthCheckins, now);
  const context: GateContext = {
    ...payload,
    strengthBestKg,
    trainingZones,
    planWindow,
    medicalClearanceOwed: healthGroundsOweClearance(healthGrounds) || healthHold.easyOnly,
    healthLimits: { ...healthLimitsOf(healthGrounds), ...healthHold.limits },
    healthStopped: healthHold.stopped,
    healthAdvice: healthAdviceOf(healthGrounds, currentLocale()),
    declaredSessionsPerWeek: availability.targetSessionsPerWeek,
    declaredWeekdays: availability.availableWeekdays,
    declaredWeek: availability,
    restrictions: [...restrictions, ...asked],
    // France's holidays for an athlete who reads SharpIt in French; none known for the others.
    publicHolidays:
      athleteProfile?.locale === 'en'
        ? []
        : frenchPublicHolidaysBetween(
            windowStart.toISOString().slice(0, 10),
            windowEnd.toISOString().slice(0, 10),
          ),
    activityStatus: {
      status: activityStatus.status,
      untilDate:
        activityStatus.retention.kind === 'until_date' ? activityStatus.retention.untilDate : null,
    },
    transitions: transitionsOf({ goals, lived: livedStatus, status: activityStatus, today }),
  };

  return { context, snapshot };
}
