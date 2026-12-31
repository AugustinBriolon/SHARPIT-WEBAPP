import { isUniqueViolation } from '@sharpit/server/lib/prisma-errors';
import type { ActivityType, Prisma } from '@prisma/client';
import type { IActivity } from '@flow-js/garmin-connect/dist/garmin/types/activity';
import {
  matchOrCreateActivity,
  type MatchedActivity,
} from '@sharpit/server/lib/activity/list/activity-dedup';
import {
  buildGarminActivityData,
  garminDedupDurations,
  garminEnrichmentUpdate,
  mapGarminType,
} from '@sharpit/server/lib/integrations/garmin/garmin-activities';
import { prisma } from '@sharpit/db/client';
import { unifyMultisportAfterSync } from '@sharpit/server/lib/activity/multisport/unify-multisport';
import { removeManualActivityObservations } from '@sharpit/server/lib/observation/manual-observation-sync';
import { loadActivityFillSnapshot } from '@sharpit/server/lib/activity/list/load-activity-fill-snapshot';
import { isProviderEnabledForClass } from '@sharpit/app/lib/integrations/source-prefs';
import { loadResolvedSourcePrefs } from '@sharpit/server/lib/integrations/source-prefs-store';
import {
  activityMergePatch,
  leadsActivity,
  otherRecorders,
} from '@sharpit/server/lib/activity/list/activity-merge-policy';
import { observationEngine } from '@sharpit/server/lib/engines/observation-engine';
import { featureEngine, featureRepository } from '@sharpit/server/lib/engines/feature-engine';
import { garminActivityToSession } from '@sharpit/server/adapters/garmin-activity-adapter';

/** The Activity API carries no RPE, feeling nor notes: those stay the athlete's to enter. */
const NO_EVALUATION = { rpe: null, feeling: null, notes: null };

/** Land whatever the athlete's order: only Garmin fills the last two. */
const ALWAYS_GARMIN = ['garminId', 'source', 'sport', 'measures'];

/** Fires an observation into the engine. Errors are logged but never fail the push. */
async function ingestGarminActivity(athleteId: string, activity: IActivity): Promise<void> {
  try {
    const rawSession = garminActivityToSession(activity, new Date());
    if (rawSession) {
      await observationEngine.ingest(athleteId, rawSession);
    }
  } catch (err) {
    console.error('[ObservationEngine] garmin-activity ingest failed:', err);
  }
}

/**
 * A duration or a sport corrected on Connect: the Core scored the session as first pushed, and
 * its dedup refuses the second push. Errors are logged but never fail the push.
 */
async function rescoreCorrectedSession(athleteId: string, activity: IActivity): Promise<void> {
  try {
    const session = garminActivityToSession(activity, new Date());
    const scored = session?.externalId
      ? await prisma.observation.findFirst({
          where: { athleteId, type: 'SESSION', source: 'GARMIN', externalId: session.externalId },
          select: { id: true, trainingDayId: true, data: true },
        })
      : null;
    if (!session?.externalId || !scored) {
      return;
    }
    const data = scored.data as Prisma.JsonObject;
    const { durationSec, sportType } = session;
    if (data.durationSec === durationSec && data.sportType === sportType) {
      return;
    }
    await prisma.observation.update({
      where: { id: scored.id },
      data: { data: { ...data, durationSec, sportType } },
    });
    await featureEngine.refreshSessionFeaturesForExternalId(athleteId, session.externalId);
    await featureRepository.invalidateLoadWindow(athleteId, scored.trainingDayId);
  } catch (err) {
    console.error('[ObservationEngine] garmin-activity rescore failed:', err);
  }
}

async function removeStravaSessionObservation(athleteId: string, stravaId: string): Promise<void> {
  await prisma.observation.deleteMany({
    where: { athleteId, type: 'SESSION', source: 'STRAVA', externalId: stravaId },
  });
}

export interface GarminActivityIngestResult {
  imported: number;
  updated: number;
  merged: number;
  skipped: number;
  /** Sessions created or changed — for records and the athlete state. */
  changedActivityIds: string[];
  changedTypes: ActivityType[];
}

type Outcome = 'imported' | 'updated' | 'merged' | 'skipped';
type Change = { outcome: Outcome; id?: string; type?: ActivityType };

/** A session pushed again (synced from a second device, edited on Connect): its row follows. */
async function updateOwnGarminRow(
  athleteId: string,
  row: { id: string; garminId: string | null; stravaId: string | null; source: string },
  activity: IActivity,
  type: ActivityType,
): Promise<Change> {
  const existing = await loadActivityFillSnapshot(row.id);
  // Alone on the session, Garmin corrects itself; shared, it stays behind who comes before it.
  const leads =
    otherRecorders(row, 'garmin').length === 0 ||
    leadsActivity(await loadResolvedSourcePrefs(athleteId), 'garmin', row);
  const enrichment = garminEnrichmentUpdate(
    activity,
    NO_EVALUATION,
    type,
    row.stravaId,
    row.source,
  );
  const patch = existing
    ? activityMergePatch(existing, enrichment, leads, ALWAYS_GARMIN)
    : enrichment;
  await prisma.activity.update({ where: { id: row.id }, data: patch });
  await rescoreCorrectedSession(athleteId, activity);
  return { outcome: 'updated', id: row.id, type };
}

async function mergeIntoMatch(
  athleteId: string,
  match: MatchedActivity,
  activity: IActivity,
  type: ActivityType,
): Promise<Change> {
  const garminId = String(activity.activityId);
  if (match.garminId && match.garminId !== garminId) {
    return { outcome: 'skipped' };
  }
  const [prefs, existing] = await Promise.all([
    loadResolvedSourcePrefs(athleteId),
    loadActivityFillSnapshot(match.id),
  ]);
  const leads = leadsActivity(prefs, 'garmin', match);
  const enrichment = garminEnrichmentUpdate(
    activity,
    NO_EVALUATION,
    type,
    match.stravaId,
    match.source,
  );
  await prisma.activity.update({
    where: { id: match.id },
    data: existing ? activityMergePatch(existing, enrichment, leads, ALWAYS_GARMIN) : enrichment,
  });
  // One session, one load in the Core. Leading, Garmin's session replaces what the first source
  // sent — Apple Health's (no provider id, ADR-054) and Strava's (its own externalId, which the
  // engine's dedup cannot match). Behind another primary, that first session keeps counting.
  if (leads && !match.garminId) {
    await removeManualActivityObservations(athleteId, match.id);
    if (match.stravaId) {
      await removeStravaSessionObservation(athleteId, match.stravaId);
    }
  }
  // An absorbed leg's load is counted by its parent (unification dropped its observation).
  if (leads && !match.mergedIntoId) {
    await ingestGarminActivity(athleteId, activity);
  }
  return { outcome: 'merged', id: match.id, type };
}

async function matchOrImport(
  athleteId: string,
  activity: IActivity,
  type: ActivityType,
): Promise<Change> {
  const { duration, altDurations } = garminDedupDurations(activity, type);
  let found: Awaited<ReturnType<typeof matchOrCreateActivity<{ id: string }>>>;
  try {
    found = await matchOrCreateActivity(
      athleteId,
      {
        type,
        date: new Date(activity.startTimeLocal),
        duration,
        altDurations,
        distanceM: activity.distance > 0 ? activity.distance : null,
        garminId: String(activity.activityId),
      },
      (db) =>
        db.activity.create({
          data: { ...buildGarminActivityData(activity, NO_EVALUATION, type), athleteId },
        }),
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { outcome: 'skipped' };
    }
    throw error;
  }
  if ('match' in found) {
    return mergeIntoMatch(athleteId, found.match, activity, type);
  }
  await ingestGarminActivity(athleteId, activity);
  return { outcome: 'imported', id: found.created.id, type };
}

async function ingestOne(athleteId: string, activity: IActivity): Promise<Change> {
  const type = mapGarminType(activity.activityType?.typeKey ?? '');
  if (!type) {
    return { outcome: 'skipped' };
  }
  const garminId = String(activity.activityId);
  const own = await prisma.activity.findFirst({
    where: { garminId, athleteId },
    select: { id: true, garminId: true, stravaId: true, source: true },
  });
  if (own) {
    return updateOwnGarminRow(athleteId, own, activity, type);
  }
  return matchOrImport(athleteId, activity, type);
}

/**
 * Imports or merges the sessions Garmin pushed (Activity API), in order: a session another
 * source recorded first is merged under the athlete's order for activities (ADR-103, ADR-247).
 */
export async function ingestGarminActivities(
  athleteId: string,
  activities: IActivity[],
): Promise<GarminActivityIngestResult> {
  const result: GarminActivityIngestResult = {
    imported: 0,
    updated: 0,
    merged: 0,
    skipped: 0,
    changedActivityIds: [],
    changedTypes: [],
  };
  const prefs = await loadResolvedSourcePrefs(athleteId);
  if (!isProviderEnabledForClass(prefs, 'activities', 'garmin')) {
    result.skipped = activities.length;
    return result;
  }
  for (const activity of activities) {
    const change = await ingestOne(athleteId, activity);
    result[change.outcome] += 1;
    if (change.id && change.type) {
      result.changedActivityIds.push(change.id);
      result.changedTypes.push(change.type);
    }
  }
  if (result.changedActivityIds.length > 0) {
    await unifyMultisportAfterSync(athleteId, result.changedActivityIds);
    await prisma.garminAccount.updateMany({
      where: { athleteId },
      data: { lastActivitySyncAt: new Date() },
    });
  }
  return result;
}
